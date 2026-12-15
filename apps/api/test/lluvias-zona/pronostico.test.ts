import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { diasDePronostico } from '../../src/modules/pronostico/service';
import type { ForecastProvider, RecorridoProviders } from '../../src/modules/recorrido/providers';
import { createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T15:00:00Z');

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
  providers = { routing: null, forecast };
  app = await buildTestApp({ clock, deps: { recorrido: providers } });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
  forecast.fetch.mockClear();
  providers.forecast = forecast;
});

const get = (cookie: string | undefined, qs: string) =>
  inject(app, { method: 'GET', url: `/v1/pronostico${qs}`, cookie });

describe('GET /pronostico', () => {
  it('exige sesión y parámetros válidos', async () => {
    const u = await createUser(app);
    const cookie = await loginAs(app, u);
    expect((await get(undefined, '?lat=-33.9&lng=-60.5')).statusCode).toBe(401);
    expect((await get(cookie, '')).statusCode).toBe(400);
    expect((await get(cookie, '?lat=-33.9')).statusCode).toBe(400);
  });

  it('un punto del mapa: días, 3 y 7 días y la fuente, con la celda y no el punto', async () => {
    const u = await createUser(app);
    const res = await get(await loginAs(app, u), '?lat=-33.9123&lng=-60.5456');
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.lugar).toMatchObject({ tipo: 'punto', lat: -33.9, lng: -60.5, aproximado: false });
    expect(b.dias[0]).toEqual({ fecha: '2026-12-13', mm: 5 });
    expect(b.dias[1]).toEqual({ fecha: '2026-12-14', mm: 5 });
    expect(b.mm3d).toBe(10);
    expect(b.fuente.licencia).toBe('CC BY 4.0');
    expect(forecast.fetch).toHaveBeenCalledWith({ lat: -33.9, lng: -60.5 });
  });

  it('rechaza un punto fuera de la zona cubierta', async () => {
    const u = await createUser(app);
    const res = await get(await loginAs(app, u), '?lat=40&lng=-3');
    expect(res.statusCode).toBe(400);
    expect(forecast.fetch).not.toHaveBeenCalled();
  });

  it('un campo: con acceso usa la ubicación real; sin acceso, la pública y aproximada', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner, { name: 'Mío' });
    const stranger = await createUser(app);
    const own = (await get(await loginAs(app, owner), `?campoId=${campo.id}`)).json();
    expect(own.lugar).toMatchObject({ tipo: 'campo', nombre: 'Mío', aproximado: false });
    const other = (await get(await loginAs(app, stranger), `?campoId=${campo.id}`)).json();
    expect(other.lugar).toMatchObject({ tipo: 'campo', aproximado: true });
  });

  it('un campo oculto no existe para quien no tiene acceso', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner, { hidden: true });
    const stranger = await createUser(app);
    const res = await get(await loginAs(app, stranger), `?campoId=${campo.id}`);
    expect(res.statusCode).toBe(404);
  });

  it('sin proveedor de pronóstico responde vacío', async () => {
    providers.forecast = null;
    const u = await createUser(app);
    const b = (await get(await loginAs(app, u), '?lat=-33.9&lng=-60.5')).json();
    expect(b).toMatchObject({ dias: [], mm3d: null, fuente: null });
  });
});

describe('diasDePronostico', () => {
  it('suma los tramos por día y descarta los ya pasados', () => {
    const now = new Date('2026-12-13T15:00:00Z');
    const dias = diasDePronostico(
      [
        { t: '2026-12-13T06:00:00Z', mm: 9 },
        { t: '2026-12-13T12:00:00Z', mm: 2 },
        { t: '2026-12-13T18:00:00Z', mm: 3 },
        { t: '2026-12-14T00:00:00Z', mm: 1 },
      ],
      now,
    );
    expect(dias).toEqual([
      { fecha: '2026-12-13', mm: 5 },
      { fecha: '2026-12-14', mm: 1 },
    ]);
  });
});
