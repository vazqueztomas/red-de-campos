import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lotes, notifications } from '../../src/db/schema';
import { runLaboresAvisos } from '../../src/modules/labores/avisos';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp({ clock: createTestClock('2026-12-15T15:00:00Z') });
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
  const lector = await createUser(app);
  const editor = await createUser(app);
  const outsider = await createUser(app);
  await addMember(app, campo, lector, 'lector');
  await addMember(app, campo, editor, 'editor');
  const [lote] = await app.db
    .insert(lotes)
    .values({ campoId: campo.id, name: 'Lote 1' })
    .returning();
  return { owner, campo, lector, editor, outsider, lote: lote! };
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

const body = (loteId: string, over: Record<string, unknown> = {}) => ({
  loteId,
  tipo: 'siembra',
  fecha: '2026-10-05',
  cultivo: 'Soja',
  detalle: { variedad: 'DM 46i', densidad: 320000 },
  ...over,
});

describe('labores', () => {
  it('el responsable y el editor crean; es idempotente y calcula la campaña', async () => {
    const { owner, editor, campo, lote } = await setup();
    const id = randomUUID();
    const r1 = await call(owner, 'PUT', `/campos/${campo.id}/labores/${id}`, body(lote.id));
    expect(r1.statusCode).toBe(201);
    expect(r1.json()).toMatchObject({
      campana: '2026/27',
      estado: 'planificada',
      loteNombre: 'Lote 1',
    });
    const r2 = await call(
      owner,
      'PUT',
      `/campos/${campo.id}/labores/${id}`,
      body(lote.id, { estado: 'hecha' }),
    );
    expect(r2.statusCode).toBe(200);
    expect(r2.json().estado).toBe('hecha');
    const r3 = await call(
      editor,
      'PUT',
      `/campos/${campo.id}/labores/${randomUUID()}`,
      body(lote.id, { tipo: 'cosecha', fecha: '2026-03-01' }),
    );
    expect(r3.statusCode).toBe(201);
    const list = await call(owner, 'GET', `/campos/${campo.id}/labores`);
    expect(list.json().labores).toHaveLength(2);
    expect(list.json().campanas).toContain('2025/26');
    const f = await call(owner, 'GET', `/campos/${campo.id}/labores?campana=2025/26`);
    expect(f.json().labores).toHaveLength(1);
  });

  it('el lector lee pero no escribe; un externo no ve nada; sin sesión 401', async () => {
    const { owner, lector, outsider, campo, lote } = await setup();
    const id = randomUUID();
    await call(owner, 'PUT', `/campos/${campo.id}/labores/${id}`, body(lote.id));
    expect((await call(lector, 'GET', `/campos/${campo.id}/labores`)).json().labores).toHaveLength(
      1,
    );
    expect(
      (await call(lector, 'PUT', `/campos/${campo.id}/labores/${randomUUID()}`, body(lote.id)))
        .statusCode,
    ).toBe(403);
    expect((await call(lector, 'DELETE', `/campos/${campo.id}/labores/${id}`)).statusCode).toBe(
      403,
    );
    expect((await call(outsider, 'GET', `/campos/${campo.id}/labores`)).statusCode).toBe(403);
    expect((await call(null, 'GET', `/campos/${campo.id}/labores`)).statusCode).toBe(401);
  });

  it('valida: lote de otro campo, fecha fin anterior y tipo inválido', async () => {
    const { owner, campo, lote } = await setup();
    const otro = await createCampo(app, owner);
    const [loteOtro] = await app.db
      .insert(lotes)
      .values({ campoId: otro.id, name: 'X' })
      .returning();
    const put = (b: unknown) =>
      call(owner, 'PUT', `/campos/${campo.id}/labores/${randomUUID()}`, b);
    expect((await put(body(loteOtro!.id))).statusCode).toBe(400);
    expect((await put(body(lote.id, { fechaFin: '2026-10-01' }))).statusCode).toBe(400);
    expect((await put(body(lote.id, { tipo: 'baile' }))).statusCode).toBe(400);
  });

  it('borra y no deja tocar una labor de otro campo', async () => {
    const { owner, campo, lote } = await setup();
    const otro = await createCampo(app, owner);
    const id = randomUUID();
    await call(owner, 'PUT', `/campos/${campo.id}/labores/${id}`, body(lote.id));
    expect(
      (await call(owner, 'PUT', `/campos/${otro.id}/labores/${id}`, body(lote.id))).statusCode,
    ).toBeGreaterThanOrEqual(400);
    expect((await call(owner, 'DELETE', `/campos/${campo.id}/labores/${id}`)).statusCode).toBe(204);
    expect((await call(owner, 'GET', `/campos/${campo.id}/labores`)).json().labores).toHaveLength(
      0,
    );
  });

  it('avisa una vez a responsable y editor de lo planificado para mañana', async () => {
    const { owner, editor, lector, campo, lote } = await setup();
    await call(
      owner,
      'PUT',
      `/campos/${campo.id}/labores/${randomUUID()}`,
      body(lote.id, { tipo: 'aplicacion', fecha: '2026-12-16' }),
    );
    await call(
      owner,
      'PUT',
      `/campos/${campo.id}/labores/${randomUUID()}`,
      body(lote.id, { fecha: '2026-12-16', estado: 'hecha' }),
    );
    await call(
      owner,
      'PUT',
      `/campos/${campo.id}/labores/${randomUUID()}`,
      body(lote.id, { fecha: '2026-12-20' }),
    );
    const r = await runLaboresAvisos(app);
    expect(r.notified).toBe(2);
    expect((await runLaboresAvisos(app)).notified).toBe(0);
    const rows = await app.db.select().from(notifications);
    expect(rows.map((n) => n.userId).sort()).toEqual([owner.id, editor.id].sort());
    expect(rows.some((n) => n.userId === lector.id)).toBe(false);
    expect(rows[0]!.type).toBe('labor_manana');
  });
});
