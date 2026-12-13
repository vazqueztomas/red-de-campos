import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminAreas, countries } from '../src/db/schema';
import { seedGeo } from '../src/db/seed-geo';
import { buildTestApp, resetDb } from './helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;

beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await seedGeo(app.db);
});

const get = (url: string) => app.inject({ method: 'GET', url });

describe('seedGeo', () => {
  it('es idempotente', async () => {
    const count = async () =>
      (await app.db.select({ n: sql<number>`count(*)::int` }).from(adminAreas))[0]!.n;
    const before = await count();
    await seedGeo(app.db);
    expect(await count()).toBe(before);
    const cs = await app.db.select().from(countries);
    expect(cs).toHaveLength(3);
  });

  it('no pisa áreas existentes sin código ni duplica países', async () => {
    const [ba] = await app.db
      .select()
      .from(adminAreas)
      .where(and(eq(adminAreas.level, 1), eq(adminAreas.name, 'Buenos Aires')));
    expect(ba?.code).toBe('06');
  });
});

describe('GET /v1/countries', () => {
  it('devuelve AR, UY y PY con el mes de inicio de campaña', async () => {
    const res = await get('/v1/countries');
    expect(res.statusCode).toBe(200);
    const { items } = res.json();
    expect(items.map((c: { code: string }) => c.code).sort()).toEqual(['AR', 'PY', 'UY']);
    expect(items.find((c: { code: string }) => c.code === 'AR')).toMatchObject({
      name: 'Argentina',
      campaignStartMonth: 7,
    });
  });
});

describe('GET /v1/admin-areas', () => {
  it('level=1 devuelve las 24 provincias ordenadas', async () => {
    const res = await get('/v1/admin-areas?country=AR&level=1');
    expect(res.statusCode).toBe(200);
    const { items } = res.json();
    expect(items).toHaveLength(24);
    expect(items[0]).toMatchObject({ countryCode: 'AR', level: 1, parentId: null });
    expect(items.map((a: { name: string }) => a.name)).toContain('Córdoba');
  });

  it('level=2 con parent=Buenos Aires devuelve 135 partidos', async () => {
    const prov = (await get('/v1/admin-areas?country=AR&level=1'))
      .json()
      .items.find((a: { name: string }) => a.name === 'Buenos Aires');
    const res = await get(`/v1/admin-areas?country=AR&level=2&parent=${prov.id}`);
    expect(res.statusCode).toBe(200);
    const { items } = res.json();
    expect(items).toHaveLength(135);
    expect(items.every((a: { parentId: string }) => a.parentId === prov.id)).toBe(true);
    expect(items.map((a: { name: string }) => a.name)).toContain('Pergamino');
  });

  it('UY y PY no tienen áreas todavía', async () => {
    const res = await get('/v1/admin-areas?country=UY&level=1');
    expect(res.json().items).toEqual([]);
  });

  it('valida los parámetros', async () => {
    expect((await get('/v1/admin-areas?level=1')).statusCode).toBe(400);
    expect((await get('/v1/admin-areas?country=AR&level=3')).statusCode).toBe(400);
    expect((await get('/v1/admin-areas?country=AR&level=2&parent=x')).statusCode).toBe(400);
  });
});
