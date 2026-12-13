import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campos, usageEvents } from '../src/db/schema';
import { createCampo, createUser, ensureGeo, GEO, inject, loginAs } from './factories';
import { buildTestApp, createTestClock, resetDb } from './helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
let cookie: string;
let owner: Awaited<ReturnType<typeof createUser>>;
let searcher: Awaited<ReturnType<typeof createUser>>;

beforeAll(async () => {
  app = await buildTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
  owner = await createUser(app);
  searcher = await createUser(app);
  cookie = await loginAs(app, searcher);
});

const search = (query: Record<string, string | number>, c: string | null = cookie) =>
  inject(app, {
    method: 'GET',
    url: '/v1/search/campos',
    query: query as never,
    cookie: c ?? undefined,
  });

describe('GET /v1/search/campos', () => {
  it('requiere sesión', async () => {
    const res = await search({ q: 'campo' }, null);
    expect(res.statusCode).toBe(401);
  });

  it('"la union" encuentra "La Unión" (sin tildes)', async () => {
    await createCampo(app, owner, { name: 'La Unión' });
    await createCampo(app, owner, { name: 'Otro Campo Distinto' });
    const res = await search({ q: 'la union' });
    expect(res.statusCode).toBe(200);
    expect(res.json().items.map((i: { name: string }) => i.name)).toEqual(['La Unión']);
  });

  it('también busca por localidad sin tildes y sin distinguir mayúsculas', async () => {
    await createCampo(app, owner, { name: 'Don Mario', localidad: 'Río Cuarto' });
    const res = await search({ q: 'RIO cuar' });
    expect(res.json().items).toHaveLength(1);
  });

  it('encuentra con errores de tipeo', async () => {
    await createCampo(app, owner, { name: 'La Esperanza' });
    const res = await search({ q: 'La Esperansa' });
    expect(res.json().items).toHaveLength(1);
  });

  it('el % y _ del texto no actúan como comodines', async () => {
    await createCampo(app, owner, { name: 'La Esperanza', localidad: 'Pergamino' });
    const res = await search({ q: '%' });
    expect(res.json().items).toHaveLength(0);
  });

  it('no devuelve ocultos ni borrados', async () => {
    await createCampo(app, owner, { name: 'Campo Visible' });
    await createCampo(app, owner, { name: 'Campo Oculto', hidden: true });
    const borrado = await createCampo(app, owner, { name: 'Campo Borrado' });
    await app.db.update(campos).set({ deletedAt: new Date() }).where(eq(campos.id, borrado.id));
    const res = await search({ q: 'Campo' });
    expect(res.json().items.map((i: { name: string }) => i.name)).toEqual(['Campo Visible']);
  });

  it('serializa con toPublicCampo: sin ubicación exacta ni datos privados', async () => {
    await createCampo(app, owner, {
      name: 'Campo Privado',
      comoLlegar: 'Ruta 8 km 200',
      contacto: { nombre: 'Juan', telefono: '1155' },
    });
    const res = await search({ q: 'Campo Privado' });
    const item = res.json().items[0];
    for (const k of ['location', 'comoLlegar', 'contactoNombre', 'contactoTelefono', 'lotes']) {
      expect(item).not.toHaveProperty(k);
    }
    expect(item.superficieRango).toBe('100–500');
    expect(item.ubicacionAprox).toBeDefined();
    expect(item.area1).toEqual({ id: GEO.buenosAires, name: 'Buenos Aires' });
  });

  it('cerca de mí: filtra por radio, ordena por cercanía y redondea la distancia a 5 km', async () => {
    await createCampo(app, owner, { name: 'Cercano', location: { lat: -33.89, lng: -60.57 } });
    await createCampo(app, owner, { name: 'Medio', location: { lat: -33.89, lng: -60.0 } });
    await createCampo(app, owner, { name: 'Lejano', location: { lat: -31.4, lng: -64.2 } });
    const res = await search({ lat: -33.89, lng: -60.57, radiusKm: 100 });
    const items = res.json().items as Array<{ name: string; distanciaKmAprox: number }>;
    expect(items.map((i) => i.name)).toEqual(['Cercano', 'Medio']);
    for (const i of items) expect(i.distanciaKmAprox % 5).toBe(0);
    expect(items[0]!.distanciaKmAprox).toBeLessThanOrEqual(5);
    expect(items[1]!.distanciaKmAprox).toBeGreaterThanOrEqual(45);
    expect(items[1]!.distanciaKmAprox).toBeLessThanOrEqual(60);
  });

  it('sin punto no devuelve distanciaKmAprox', async () => {
    await createCampo(app, owner, { name: 'Campo Uno' });
    const item = (await search({ q: 'Campo Uno' })).json().items[0];
    expect(item).not.toHaveProperty('distanciaKmAprox');
  });

  it('radio máximo 200 km: 201 da 400, 200 pasa', async () => {
    const bad = await search({ lat: -33.89, lng: -60.57, radiusKm: 201 });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('validation_error');
    const ok = await search({ lat: -33.89, lng: -60.57, radiusKm: 200 });
    expect(ok.statusCode).toBe(200);
  });

  it('lat sin lng da 400', async () => {
    expect((await search({ lat: -33 })).statusCode).toBe(400);
  });

  it('filtra por provincia y partido', async () => {
    await createCampo(app, owner, { name: 'Campo BA' });
    await createCampo(app, owner, {
      name: 'Campo CBA',
      area1Id: GEO.cordoba,
      area2Id: GEO.cordobaCapital,
    });
    const r1 = await search({ q: 'Campo', area1Id: GEO.cordoba });
    expect(r1.json().items.map((i: { name: string }) => i.name)).toEqual(['Campo CBA']);
    const r2 = await search({ q: 'Campo', area2Id: GEO.pergamino });
    expect(r2.json().items.map((i: { name: string }) => i.name)).toEqual(['Campo BA']);
  });

  it('pagina de a 20 con offset y hasMore', async () => {
    for (let i = 0; i < 22; i++) await createCampo(app, owner, { name: `Estancia ${i}` });
    const p1 = (await search({ q: 'Estancia' })).json();
    expect(p1.items).toHaveLength(20);
    expect(p1.hasMore).toBe(true);
    const p2 = (await search({ q: 'Estancia', offset: 20 })).json();
    expect(p2.items).toHaveLength(2);
    expect(p2.hasMore).toBe(false);
  });

  it('registra el usage_event busqueda', async () => {
    await search({ q: 'algo' });
    await new Promise((r) => setTimeout(r, 100));
    const rows = await app.db.select().from(usageEvents);
    expect(rows.filter((r) => r.type === 'busqueda' && r.userId === searcher.id)).toHaveLength(1);
  });

  it('rate limit: 60 por minuto por usuario, el 61º da 429 y se libera con el tiempo', async () => {
    for (let i = 0; i < 60; i++) expect((await search({ q: 'x' })).statusCode).toBe(200);
    const blocked = await search({ q: 'x' });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('rate_limited');
    // otro usuario no se ve afectado
    const other = await loginAs(app, await createUser(app));
    expect((await search({ q: 'x' }, other)).statusCode).toBe(200);
    clock.advance(61_000);
    expect((await search({ q: 'x' })).statusCode).toBe(200);
  });
});
