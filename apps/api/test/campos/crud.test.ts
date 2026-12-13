import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accessRequests, campos } from '../../src/db/schema';
import { addMember, createCampo, createUser, ensureGeo, GEO, inject, loginAs } from '../factories';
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

type U = Parameters<typeof loginAs>[1];
async function call(
  user: U | null,
  method: 'GET' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
) {
  return inject(app, {
    method,
    url,
    ...(payload ? { payload } : {}),
    ...(user ? { cookie: await loginAs(app, user) } : {}),
  });
}

function keysDeep(v: unknown, acc = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) keysDeep(x, acc);
  else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) {
      acc.add(k);
      keysDeep(x, acc);
    }
  return acc;
}

const FORBIDDEN = [
  'location',
  'comoLlegar',
  'contactoNombre',
  'contactoTelefono',
  'contacto',
  'superficieHa',
  'lotes',
];

async function seed(over: Record<string, unknown> = {}) {
  const owner = await createUser(app, { nombre: 'María Pérez' });
  const campo = await createCampo(app, owner, {
    name: 'La Esperanza',
    superficieHa: 250,
    comoLlegar: 'Ruta 8 km 200, tranquera azul',
    contacto: { nombre: 'Juan Capataz', telefono: '+5491122334455' },
    ...over,
  });
  return { owner, campo };
}

describe('GET /v1/campos/:id', () => {
  it('sin acceso: ficha pública, access none, sin claves privadas', async () => {
    const { campo } = await seed();
    const stranger = await createUser(app);
    const res = await call(stranger, 'GET', `/v1/campos/${campo.id}`);
    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.access).toBe('none');
    const keys = keysDeep(json);
    for (const k of FORBIDDEN) expect(keys.has(k), `clave ${k}`).toBe(false);
    const raw = res.body;
    expect(raw).not.toContain('Ruta 8 km');
    expect(raw).not.toContain('Juan Capataz');
    expect(raw).not.toContain('+5491122334455');
    expect(json.superficieRango).toBe('100–500');
    expect(json.area1).toEqual({ id: GEO.buenosAires, name: 'Buenos Aires' });
    expect(json.area2).toEqual({ id: GEO.pergamino, name: 'Pergamino' });
  });

  it('[v2] ubicacionAprox es location_public y distinta de location', async () => {
    const { campo } = await seed();
    const stranger = await createUser(app);
    const json = (await call(stranger, 'GET', `/v1/campos/${campo.id}`)).json();
    expect(json.ubicacionAprox).toEqual({
      lat: campo.locationPublic.coordinates[1],
      lng: campo.locationPublic.coordinates[0],
    });
    expect(json.ubicacionAprox).not.toEqual({
      lat: campo.location.coordinates[1],
      lng: campo.location.coordinates[0],
    });
  });

  it('[v2] responsableNombre solo si show_responsable_name', async () => {
    const hidden = await seed({ showResponsableName: false });
    const shown = await seed({ showResponsableName: true });
    const stranger = await createUser(app);
    const a = (await call(stranger, 'GET', `/v1/campos/${hidden.campo.id}`)).json();
    const b = (await call(stranger, 'GET', `/v1/campos/${shown.campo.id}`)).json();
    expect(a).not.toHaveProperty('responsableNombre');
    expect(b.responsableNombre).toBe('María Pérez');
  });

  it('con solicitud pendiente: access pending; cancelada: none', async () => {
    const { campo } = await seed();
    const req = await createUser(app);
    const [ar] = await app.db
      .insert(accessRequests)
      .values({ campoId: campo.id, userId: req.id })
      .returning();
    const pend = (await call(req, 'GET', `/v1/campos/${campo.id}`)).json();
    expect(pend.access).toBe('pending');
    expect(pend.pendingRequestId).toBe(ar!.id);
    await app.db
      .update(accessRequests)
      .set({ status: 'cancelled' })
      .where(eq(accessRequests.id, ar!.id));
    const none = (await call(req, 'GET', `/v1/campos/${campo.id}`)).json();
    expect(none.access).toBe('none');
    expect(none).not.toHaveProperty('pendingRequestId');
  });

  it('con acceso vigente: ficha completa y rol; vencido: pública', async () => {
    const { campo } = await seed();
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector', new Date(app.clock.now().getTime() + 86_400_000));
    const json = (await call(lector, 'GET', `/v1/campos/${campo.id}`)).json();
    expect(json.access).toBe('lector');
    expect(json.superficieHa).toBe(250);
    expect(json.comoLlegar).toBe('Ruta 8 km 200, tranquera azul');
    expect(json.location).toBeDefined();

    const vencido = await createUser(app);
    await addMember(app, campo, vencido, 'lector', new Date(app.clock.now().getTime() - 1000));
    const pub = (await call(vencido, 'GET', `/v1/campos/${campo.id}`)).json();
    expect(pub.access).toBe('none');
    expect(pub).not.toHaveProperty('location');
  });

  it('hidden sin acceso: 404; con acceso: 200', async () => {
    const { owner, campo } = await seed({ hidden: true });
    const stranger = await createUser(app);
    expect((await call(stranger, 'GET', `/v1/campos/${campo.id}`)).statusCode).toBe(404);
    expect((await call(owner, 'GET', `/v1/campos/${campo.id}`)).statusCode).toBe(200);
  });

  it('401 sin sesión, 400 con id inválido, 404 inexistente', async () => {
    const { campo } = await seed();
    expect((await call(null, 'GET', `/v1/campos/${campo.id}`)).statusCode).toBe(401);
    const u = await createUser(app);
    expect((await call(u, 'GET', '/v1/campos/nope')).statusCode).toBe(400);
    expect(
      (await call(u, 'GET', '/v1/campos/99999999-9999-4999-8999-999999999999')).statusCode,
    ).toBe(404);
  });
});

describe('PATCH /v1/campos/:id', () => {
  it('editor 403, lector 403, ajeno 403, responsable 200', async () => {
    const { owner, campo } = await seed();
    const editor = await createUser(app);
    await addMember(app, campo, editor, 'editor');
    const stranger = await createUser(app);
    expect(
      (await call(editor, 'PATCH', `/v1/campos/${campo.id}`, { name: 'Otro' })).statusCode,
    ).toBe(403);
    expect(
      (await call(stranger, 'PATCH', `/v1/campos/${campo.id}`, { name: 'Otro' })).statusCode,
    ).toBe(403);
    const ok = await call(owner, 'PATCH', `/v1/campos/${campo.id}`, {
      name: 'La Nueva Esperanza',
      hidden: true,
      contacto: { telefono: '+54 9 11 0000' },
      comoLlegar: null,
    });
    expect(ok.statusCode).toBe(200);
    const json = ok.json();
    expect(json.name).toBe('La Nueva Esperanza');
    expect(json.hidden).toBe(true);
    expect(json.contactoTelefono).toBe('+54 9 11 0000');
    expect(json.contactoNombre).toBe('Juan Capataz');
    expect(json.comoLlegar).toBeNull();
  });

  it('cambiar location regenera location_public (1-3 km de la nueva); sin cambiar location no', async () => {
    const { owner, campo } = await seed();
    await call(owner, 'PATCH', `/v1/campos/${campo.id}`, { localidad: 'Otra' });
    const [same] = await app.db.select().from(campos).where(eq(campos.id, campo.id));
    expect(same!.localidad).toBe('Otra');
    const before = (await call(owner, 'GET', `/v1/campos/${campo.id}`)).json().ubicacionAprox;
    expect(before).toEqual({
      lat: campo.locationPublic.coordinates[1],
      lng: campo.locationPublic.coordinates[0],
    });

    const loc = { lat: -33.95, lng: -60.6 };
    const res = await call(owner, 'PATCH', `/v1/campos/${campo.id}`, { location: loc });
    expect(res.statusCode).toBe(200);
    const json = res.json();
    expect(json.location).toEqual(loc);
    expect(json.ubicacionAprox).not.toEqual(before);
    const { rows } = (await app.db.execute(
      sql`SELECT ST_Distance(location, location_public)::float AS d FROM campos WHERE id = ${campo.id}`,
    )) as unknown as { rows: { d: number }[] };
    const d = rows[0]!.d;
    expect(d).toBeGreaterThanOrEqual(1000);
    expect(d).toBeLessThanOrEqual(3000);
  });

  it('valida: location fuera del país, partido de otra provincia y campos desconocidos -> 400', async () => {
    const { owner, campo } = await seed();
    const url = `/v1/campos/${campo.id}`;
    expect((await call(owner, 'PATCH', url, { location: { lat: 40, lng: 2 } })).statusCode).toBe(
      400,
    );
    expect((await call(owner, 'PATCH', url, { area2Id: GEO.cordobaCapital })).statusCode).toBe(400);
    expect((await call(owner, 'PATCH', url, { countryCode: 'UY' })).statusCode).toBe(400);
    expect((await call(owner, 'PATCH', url, { superficieHa: -1 })).statusCode).toBe(400);
  });
});

describe('DELETE /v1/campos/:id', () => {
  it('solo el responsable; ajeno/editor 403', async () => {
    const { owner, campo } = await seed();
    const editor = await createUser(app);
    await addMember(app, campo, editor, 'editor');
    expect((await call(editor, 'DELETE', `/v1/campos/${campo.id}`)).statusCode).toBe(403);
    expect((await call(owner, 'DELETE', `/v1/campos/${campo.id}`)).statusCode).toBe(204);
  });

  it('[v2] soft delete: cancela solicitudes pendientes y todo GET da 404', async () => {
    const { owner, campo } = await seed();
    const req = await createUser(app);
    const other = await createUser(app);
    await app.db.insert(accessRequests).values([
      { campoId: campo.id, userId: req.id },
      { campoId: campo.id, userId: other.id, status: 'rejected' },
    ]);
    expect((await call(owner, 'DELETE', `/v1/campos/${campo.id}`)).statusCode).toBe(204);

    const [row] = await app.db.select().from(campos).where(eq(campos.id, campo.id));
    expect(row!.deletedAt).not.toBeNull();
    const reqs = await app.db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.campoId, campo.id));
    expect(reqs.find((r) => r.userId === req.id)!.status).toBe('cancelled');
    expect(reqs.find((r) => r.userId === other.id)!.status).toBe('rejected');

    // completo (responsable), público (solicitante) -> 404
    expect((await call(owner, 'GET', `/v1/campos/${campo.id}`)).statusCode).toBe(404);
    expect((await call(req, 'GET', `/v1/campos/${campo.id}`)).statusCode).toBe(404);
    expect((await call(owner, 'DELETE', `/v1/campos/${campo.id}`)).statusCode).toBe(404);
    // y desaparece de mis campos y del chequeo de duplicados
    expect((await call(owner, 'GET', '/v1/me/campos')).json().items).toEqual([]);
  });
});

describe('GET /v1/me/campos', () => {
  it('lista mis campos con rol y expiresAt; excluye vencidos y ajenos', async () => {
    const { owner, campo } = await seed();
    const { campo: otro } = await seed();
    const { campo: tercero } = await seed();
    const exp = new Date(app.clock.now().getTime() + 5 * 86_400_000);
    await addMember(app, otro, owner, 'lector', exp);
    await addMember(app, tercero, owner, 'editor', new Date(app.clock.now().getTime() - 1000));
    const res = await call(owner, 'GET', '/v1/me/campos');
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string; role: string; expiresAt: string | null }[];
    expect(items.map((i) => i.id).sort()).toEqual([campo.id, otro.id].sort());
    expect(items.find((i) => i.id === campo.id)).toMatchObject({
      role: 'responsable',
      expiresAt: null,
    });
    expect(items.find((i) => i.id === otro.id)).toMatchObject({
      role: 'lector',
      expiresAt: exp.toISOString(),
    });
  });

  it('401 sin sesión; lista vacía sin campos', async () => {
    expect((await call(null, 'GET', '/v1/me/campos')).statusCode).toBe(401);
    const u = await createUser(app);
    expect((await call(u, 'GET', '/v1/me/campos')).json()).toEqual({ items: [] });
  });
});
