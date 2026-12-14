import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pronosticoCache, rutaCache } from '../../src/db/schema';
import type {
  ForecastProvider,
  RecorridoProviders,
  RoutingProvider,
} from '../../src/modules/recorrido/providers';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T15:00:00Z');

const routing = {
  id: 'arcgis',
  nombre: 'ArcGIS (Esri)',
  // 10 km y 12 min entre cualquier par; 0 en la diagonal.
  matrix: vi.fn(async (pts: unknown[]) =>
    pts.map((_, i) =>
      pts.map((__, j) => (i === j ? { km: 0, minutos: 0 } : { km: 10, minutos: 12 })),
    ),
  ),
} satisfies RoutingProvider;

const forecast = {
  id: 'metno',
  fuente: { nombre: 'MET Noruega', url: 'https://api.met.no/', licencia: 'CC BY 4.0' },
  celdaDe: (p) => ({ lat: Math.round(p.lat * 10) / 10, lng: Math.round(p.lng * 10) / 10 }),
  fetch: vi.fn(async () => [
    { t: '2026-12-13T12:00:00Z', mm: 1 },
    { t: '2026-12-13T18:00:00Z', mm: 4 },
    { t: '2026-12-14T00:00:00Z', mm: 5 },
    ...Array.from({ length: 30 }, (_, i) => ({
      t: new Date(Date.UTC(2026, 11, 14, 6 + i * 6)).toISOString(),
      mm: 0,
    })),
  ]),
} satisfies ForecastProvider;

let providers: RecorridoProviders;
let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  providers = { routing, forecast };
  app = await buildTestApp({ clock, deps: { recorrido: providers } });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
  routing.matrix.mockClear();
  forecast.fetch.mockClear();
  providers.routing = routing;
  providers.forecast = forecast;
});

async function setup() {
  const owner = await createUser(app);
  const a = await createCampo(app, owner, { name: 'Uno' });
  const b = await createCampo(app, owner, { name: 'Dos', location: { lat: -33.95, lng: -60.4 } });
  return { owner, a, b, cookie: await loginAs(app, owner) };
}

const get = (cookie: string, qs: string) =>
  inject(app, { method: 'GET', url: `/v1/me/recorrido/datos${qs}`, cookie });

describe('GET /me/recorrido/datos', () => {
  it('exige sesión y ids válidos', async () => {
    const { cookie, a } = await setup();
    expect((await inject(app, { method: 'GET', url: '/v1/me/recorrido/datos' })).statusCode).toBe(
      401,
    );
    expect((await get(cookie, '')).statusCode).toBe(400);
    expect((await get(cookie, '?ids=no-es-uuid')).statusCode).toBe(400);
    expect((await get(cookie, `?ids=${a.id}&lat=-33`)).statusCode).toBe(400);
  });

  it('devuelve los pares por camino con su fuente, y los cachea', async () => {
    const { cookie, a, b } = await setup();
    const res = await get(cookie, `?ids=${a.id},${b.id}&lat=-33.9&lng=-60.5`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.rutasProveedor).toBe('ArcGIS (Esri)');
    // inicio, a, b → 6 pares ordenados
    expect(body.pares).toHaveLength(6);
    expect(body.pares.every((p: { fuente: string }) => p.fuente === 'arcgis')).toBe(true);
    expect(body.pares[0]).toMatchObject({ desde: 'inicio', km: 10, minutos: 12 });
    expect(routing.matrix).toHaveBeenCalledTimes(1);
    expect(await app.db.select().from(rutaCache)).toHaveLength(6);

    // Segunda vez: todo sale del caché, no se vuelve a pagar el ruteo.
    const again = await get(cookie, `?ids=${a.id},${b.id}&lat=-33.9&lng=-60.5`);
    expect(again.json().pares.every((p: { fuente: string }) => p.fuente === 'arcgis')).toBe(true);
    expect(routing.matrix).toHaveBeenCalledTimes(1);
  });

  it('si el ruteo falla, estima en línea recta y lo marca como estimado', async () => {
    const { cookie, a, b } = await setup();
    routing.matrix.mockRejectedValueOnce(new Error('sin créditos'));
    const res = await get(cookie, `?ids=${a.id},${b.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().pares).toHaveLength(2);
    expect(res.json().pares.every((p: { fuente: string }) => p.fuente === 'estimado')).toBe(true);
    expect(await app.db.select().from(rutaCache)).toHaveLength(0);
  });

  it('sin servicio de rutas configurado todo es estimado', async () => {
    const { cookie, a, b } = await setup();
    providers.routing = null;
    const res = await get(cookie, `?ids=${a.id},${b.id}`);
    expect(res.json().rutasProveedor).toBeNull();
    expect(res.json().pares.every((p: { fuente: string }) => p.fuente === 'estimado')).toBe(true);
  });

  it('no deja pedir campos sin acceso', async () => {
    const { a } = await setup();
    const ajeno = await createUser(app);
    const res = await get(await loginAs(app, ajeno), `?ids=${a.id}`);
    expect(res.statusCode).toBe(403);
    expect(routing.matrix).not.toHaveBeenCalled();
  });

  it('un lector con acceso vigente puede; vencido, no', async () => {
    const { owner, a } = await setup();
    const lector = await createUser(app);
    await addMember(app, a, lector, 'lector', new Date('2026-12-14T00:00:00Z'));
    const cookie = await loginAs(app, lector);
    expect((await get(cookie, `?ids=${a.id}`)).statusCode).toBe(200);
    clock.set('2026-12-15T00:00:00Z');
    expect((await get(cookie, `?ids=${a.id}`)).statusCode).toBe(403);
    clock.set('2026-12-13T15:00:00Z');
    expect(owner).toBeTruthy();
  });

  it('suma la lluvia prevista a 3 y 7 días, con su fuente, y la cachea 3 horas', async () => {
    const { cookie, a, b } = await setup();
    const res = await get(cookie, `?ids=${a.id},${b.id}`);
    const body = res.json();
    expect(body.pronosticoFuente).toMatchObject({ nombre: 'MET Noruega', licencia: 'CC BY 4.0' });
    const p = body.pronostico.find((x: { campoId: string }) => x.campoId === a.id);
    // tramos en curso (12:00) + 18:00 + 00:00 = 1 + 4 + 5
    expect(p.mm3d).toBe(10);
    expect(p.mm7d).toBe(10);
    const calls = forecast.fetch.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    await get(cookie, `?ids=${a.id},${b.id}`);
    expect(forecast.fetch.mock.calls.length).toBe(calls);
    expect((await app.db.select().from(pronosticoCache)).length).toBeGreaterThan(0);
  });

  it('si el pronóstico falla, queda vacío y el resto anda', async () => {
    const { cookie, a } = await setup();
    forecast.fetch.mockRejectedValueOnce(new Error('caído'));
    const res = await get(cookie, `?ids=${a.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().pronostico[0].mm3d).toBeNull();
    expect(res.json().pronosticoFuente).toBeNull();
    await app.db.delete(pronosticoCache).where(eq(pronosticoCache.key, 'x'));
  });

  it('limita los cálculos de ruta reales por persona y hora', async () => {
    const { cookie, a } = await setup();
    // cada llamada con un punto de salida distinto obliga a recalcular
    for (let i = 0; i < 20; i++) {
      const r = await get(cookie, `?ids=${a.id}&lat=-33.${100 + i}&lng=-60.5`);
      expect(r.statusCode).toBe(200);
    }
    const r = await get(cookie, `?ids=${a.id}&lat=-33.5&lng=-60.5`);
    expect(r.statusCode).toBe(429);
  });
});
