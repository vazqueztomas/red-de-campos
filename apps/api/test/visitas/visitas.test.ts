import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lotes, notifications } from '../../src/db/schema';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, resetDb } from '../helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
});

async function setup() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  const sampler = await createUser(app, { nombre: 'Muestreador Uno' });
  const sampler2 = await createUser(app);
  const editor = await createUser(app);
  const outsider = await createUser(app);
  await addMember(app, campo, sampler, 'lector');
  await addMember(app, campo, sampler2, 'lector');
  await addMember(app, campo, editor, 'editor');
  return { owner, campo, sampler, sampler2, editor, outsider };
}

async function call(
  user: { id: string } | null,
  method: 'GET' | 'PUT' | 'DELETE',
  url: string,
  payload?: unknown,
) {
  return inject(app, {
    method,
    url: `/v1${url}`,
    ...(payload !== undefined ? { payload: payload as object } : {}),
    ...(user ? { cookie: await loginAs(app, user) } : {}),
  });
}

const foto = (campoId: string) => `campos/${campoId}/visita_foto/${randomUUID()}.jpg`;
const body = (over: Record<string, unknown> = {}) => ({
  visitadaAt: '2026-12-01T13:30:00.000Z',
  nota: 'Lote húmedo, buen estado',
  ...over,
});
const put = (u: { id: string } | null, campoId: string, id = randomUUID(), b = body()) =>
  call(u, 'PUT', `/campos/${campoId}/visitas/${id}`, b);

describe('PUT /campos/:id/visitas/:visitaId', () => {
  it('401 sin sesión y 403 sin acceso o con acceso vencido', async () => {
    const { campo, outsider, owner } = await setup();
    expect((await put(null, campo.id)).statusCode).toBe(401);
    expect((await put(outsider, campo.id)).statusCode).toBe(403);
    const vencido = await createUser(app);
    await addMember(app, campo, vencido, 'lector', new Date(Date.now() - 60_000));
    expect((await put(vencido, campo.id)).statusCode).toBe(403);
    expect((await put(owner, campo.id)).statusCode).toBe(201);
  });

  it('crea con lote, ubicación y fotos; reenviar es idempotente (200, sin duplicar)', async () => {
    const { campo, sampler, owner } = await setup();
    const [lote] = await app.db
      .insert(lotes)
      .values({ campoId: campo.id, name: 'Lote 1' })
      .returning();
    const id = randomUUID();
    const b = body({
      loteId: lote!.id,
      ubicacion: { lat: -33.9, lng: -60.5 },
      precisionM: 12,
      fotoKeys: [foto(campo.id)],
    });
    const r1 = await put(sampler, campo.id, id, b);
    expect(r1.statusCode).toBe(201);
    expect(r1.json()).toMatchObject({
      id,
      loteNombre: 'Lote 1',
      authorNombre: 'Muestreador Uno',
      ubicacion: { lat: -33.9, lng: -60.5 },
      precisionM: 12,
      editable: true,
    });
    expect(r1.json().fotos).toHaveLength(1);
    const r2 = await put(sampler, campo.id, id, b);
    expect(r2.statusCode).toBe(200);
    const list = await call(owner, 'GET', `/campos/${campo.id}/visitas`);
    expect(list.json().visitas).toHaveLength(1);
  });

  it('valida fotos (otro campo, otro tipo, demasiadas) y lote ajeno', async () => {
    const { campo, sampler, owner } = await setup();
    const otro = await createCampo(app, owner);
    expect(
      (await put(sampler, campo.id, randomUUID(), body({ fotoKeys: [foto(otro.id)] }))).statusCode,
    ).toBe(400);
    const novedad = `campos/${campo.id}/novedad_foto/${randomUUID()}.jpg`;
    expect(
      (await put(sampler, campo.id, randomUUID(), body({ fotoKeys: [novedad] }))).statusCode,
    ).toBe(400);
    const siete = Array.from({ length: 7 }, () => foto(campo.id));
    expect((await put(sampler, campo.id, randomUUID(), body({ fotoKeys: siete }))).statusCode).toBe(
      400,
    );
    const [l] = await app.db.insert(lotes).values({ campoId: otro.id, name: 'Ajeno' }).returning();
    expect((await put(sampler, campo.id, randomUUID(), body({ loteId: l!.id }))).statusCode).toBe(
      400,
    );
  });

  it('no deja pisar la visita de otro con el mismo UUID', async () => {
    const { campo, sampler, sampler2 } = await setup();
    const id = randomUUID();
    await put(sampler, campo.id, id);
    expect((await put(sampler2, campo.id, id)).statusCode).toBe(403);
  });

  it('el autor edita solo dentro de las 24 h', async () => {
    const { campo, sampler } = await setup();
    const id = randomUUID();
    await put(sampler, campo.id, id);
    const edit = await put(sampler, campo.id, id, body({ nota: 'corregida' }));
    expect(edit.statusCode).toBe(200);
    expect(edit.json().nota).toBe('corregida');
    await app.db.execute(
      `UPDATE visitas SET created_at = now() - interval '25 hours' WHERE id = '${id}'` as never,
    );
    const late = await put(sampler, campo.id, id, body({ nota: 'tarde' }));
    expect(late.statusCode).toBe(403);
    expect(late.json().error.code).toBe('edit_window_closed');
  });

  it('avisa al responsable una sola vez, no al autor', async () => {
    const { campo, sampler, owner } = await setup();
    const id = randomUUID();
    await put(sampler, campo.id, id);
    await put(sampler, campo.id, id, body({ nota: 'otra' }));
    await put(owner, campo.id);
    const rows = await app.db.select().from(notifications);
    const nuevas = rows.filter((n) => n.type === 'visita_nueva');
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0]!.userId).toBe(owner.id);
  });
});

describe('GET /campos/:id/visitas', () => {
  it('responsable y editor ven todas; el muestreador solo las propias', async () => {
    const { campo, sampler, sampler2, owner, editor } = await setup();
    await put(sampler, campo.id);
    await put(sampler2, campo.id);
    const ven = async (u: { id: string }) =>
      (await call(u, 'GET', `/campos/${campo.id}/visitas`)).json().visitas.length;
    expect(await ven(owner)).toBe(2);
    expect(await ven(editor)).toBe(2);
    expect(await ven(sampler)).toBe(1);
  });

  it('filtra por lote y autor, pagina por cursor y excluye ocultas', async () => {
    const { campo, sampler, sampler2, owner } = await setup();
    const [lote] = await app.db.insert(lotes).values({ campoId: campo.id, name: 'L' }).returning();
    for (let i = 0; i < 3; i++) {
      await put(
        sampler,
        campo.id,
        randomUUID(),
        body({ visitadaAt: `2026-12-0${i + 1}T10:00:00Z`, loteId: lote!.id }),
      );
    }
    await put(sampler2, campo.id);
    const p1 = (await call(owner, 'GET', `/campos/${campo.id}/visitas?limit=2`)).json();
    expect(p1.visitas).toHaveLength(2);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = (
      await call(owner, 'GET', `/campos/${campo.id}/visitas?limit=2&cursor=${p1.nextCursor}`)
    ).json();
    expect(p2.visitas).toHaveLength(2);
    expect(p2.nextCursor).toBeNull();
    const byLote = (
      await call(owner, 'GET', `/campos/${campo.id}/visitas?loteId=${lote!.id}`)
    ).json();
    expect(byLote.visitas).toHaveLength(3);
    const byAuthor = (
      await call(owner, 'GET', `/campos/${campo.id}/visitas?authorId=${sampler2.id}`)
    ).json();
    expect(byAuthor.visitas).toHaveLength(1);
    await call(owner, 'DELETE', `/campos/${campo.id}/visitas/${byAuthor.visitas[0].id}`);
    expect((await call(owner, 'GET', `/campos/${campo.id}/visitas`)).json().visitas).toHaveLength(
      3,
    );
  });

  it('403 sin acceso, 400 con cursor inválido', async () => {
    const { campo, outsider, owner } = await setup();
    expect((await call(outsider, 'GET', `/campos/${campo.id}/visitas`)).statusCode).toBe(403);
    expect((await call(owner, 'GET', `/campos/${campo.id}/visitas?cursor=xx`)).statusCode).toBe(
      400,
    );
  });
});

describe('GET /me/visitas y DELETE', () => {
  it('lista las propias solo mientras el acceso está vigente', async () => {
    const { campo, sampler } = await setup();
    await put(sampler, campo.id);
    expect((await call(sampler, 'GET', '/me/visitas')).json().visitas).toHaveLength(1);
    await addMember(app, campo, sampler, 'lector', new Date(Date.now() - 1000));
    expect((await call(sampler, 'GET', '/me/visitas')).json().visitas).toHaveLength(0);
  });

  it('autor borra la suya; otro muestreador no; responsable sí; idempotente', async () => {
    const { campo, sampler, sampler2, owner } = await setup();
    const id = randomUUID();
    await put(sampler, campo.id, id);
    expect((await call(sampler2, 'DELETE', `/campos/${campo.id}/visitas/${id}`)).statusCode).toBe(
      403,
    );
    expect((await call(sampler, 'DELETE', `/campos/${campo.id}/visitas/${id}`)).statusCode).toBe(
      204,
    );
    expect((await call(owner, 'DELETE', `/campos/${campo.id}/visitas/${id}`)).statusCode).toBe(204);
    expect((await call(sampler, 'GET', '/me/visitas')).json().visitas).toHaveLength(0);
  });
});
