import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { usageEvents } from '../../src/db/schema';
import { createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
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

describe('GET /v1/admin/usage/summary', () => {
  it('401 sin sesión y 403 si no es admin', async () => {
    expect((await inject(app, { method: 'GET', url: '/v1/admin/usage/summary' })).statusCode).toBe(
      401,
    );
    const u = await createUser(app);
    const res = await inject(app, {
      method: 'GET',
      url: '/v1/admin/usage/summary',
      cookie: await loginAs(app, u),
    });
    expect(res.statusCode).toBe(403);
  });

  it('agrega usuarios activos, fichas por actividad y campos por profesional dentro del rango', async () => {
    const admin = await createUser(app, { isAdmin: true });
    const owner = await createUser(app);
    const agro = await createUser(app, { actividad: 'agronomo', nombre: 'Ana' });
    const prod = await createUser(app, { actividad: 'productor', nombre: 'Pablo' });
    const c1 = await createCampo(app, owner);
    const c2 = await createCampo(app, owner);
    const at = (d: string) => new Date(`${d}T12:00:00Z`);
    const ev = (userId: string, campoId: string | null, type: string, d: string) => ({
      userId,
      campoId,
      type,
      createdAt: at(d),
    });
    await app.db.insert(usageEvents).values([
      ev(agro.id, c1.id, 'ficha_vista', '2026-12-02'),
      ev(agro.id, c1.id, 'ficha_vista', '2026-12-03'),
      ev(agro.id, c2.id, 'ficha_vista', '2026-12-03'),
      ev(prod.id, c1.id, 'ficha_vista', '2026-12-04'),
      ev(prod.id, null, 'busqueda', '2026-12-04'),
      ev(owner.id, c1.id, 'lluvia_cargada', '2026-12-05'),
      ev(agro.id, c2.id, 'ficha_vista', '2026-11-01'), // fuera de rango
    ]);
    const res = await inject(app, {
      method: 'GET',
      url: '/v1/admin/usage/summary?desde=2026-12-01&hasta=2026-12-05',
      cookie: await loginAs(app, admin),
    });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.usuariosActivos).toBe(3);
    expect(j.fichasVistasPorActividad).toEqual([
      { actividad: 'agronomo', fichasVistas: 3 },
      { actividad: 'productor', fichasVistas: 1 },
    ]);
    expect(j.camposAccedidosPorProfesional).toMatchObject([
      { nombre: 'Ana', actividad: 'agronomo', camposAccedidos: 2 },
      { nombre: 'Pablo', actividad: 'productor', camposAccedidos: 1 },
    ]);
  });

  it('400 con fechas inválidas', async () => {
    const admin = await createUser(app, { isAdmin: true });
    const res = await inject(app, {
      method: 'GET',
      url: '/v1/admin/usage/summary?desde=xx',
      cookie: await loginAs(app, admin),
    });
    expect(res.statusCode).toBe(400);
  });
});
