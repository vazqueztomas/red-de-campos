import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  evaluarHora,
  evaluarHoras,
  type HoraPronostico,
  proximaVentana,
} from '../../src/modules/pulverizar/semaforo';
import {
  type ForecastProvider,
  parseMetnoHoras,
  type RecorridoProviders,
} from '../../src/modules/recorrido/providers';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const buena: HoraPronostico = {
  t: '2026-12-13T15:00:00Z',
  vientoKmh: 8,
  humedad: 70,
  temp: 22,
  mm: 0,
};

describe('semáforo de una hora', () => {
  it('verde con viento suave, humedad alta, templado y sin lluvia', () => {
    const r = evaluarHora(buena, 0);
    expect(r.nivel).toBe('verde');
    expect(r.motivos.every((m) => m.motivo === 'ok')).toBe(true);
  });

  it.each([
    [{ vientoKmh: 17 }, 0, 'amarillo', 'viento', 'viento_alto'],
    [{ vientoKmh: 25 }, 0, 'rojo', 'viento', 'viento_muy_alto'],
    [{ vientoKmh: 1 }, 0, 'amarillo', 'viento', 'calma'],
    [{ humedad: 50 }, 0, 'amarillo', 'humedad', 'humedad_baja'],
    [{ humedad: 30 }, 0, 'rojo', 'humedad', 'humedad_muy_baja'],
    [{ temp: 30 }, 0, 'amarillo', 'temperatura', 'calor'],
    [{ temp: 35 }, 0, 'rojo', 'temperatura', 'calor_extremo'],
    [{ temp: 6 }, 0, 'amarillo', 'temperatura', 'frio'],
    [{ temp: 2 }, 0, 'rojo', 'temperatura', 'frio_extremo'],
    [{}, 0.5, 'amarillo', 'lluvia', 'lluvia_posible'],
    [{}, 2, 'rojo', 'lluvia', 'lluvia_prevista'],
  ] as const)('%j con lluvia %s → %s por %s', (cambio, mm, nivel, factor, motivo) => {
    const r = evaluarHora({ ...buena, ...cambio }, mm);
    expect(r.nivel).toBe(nivel);
    expect(r.motivos.find((m) => m.factor === factor)).toMatchObject({ nivel, motivo });
  });

  it('manda el peor factor', () => {
    expect(evaluarHora({ ...buena, vientoKmh: 17, humedad: 20 }, 0).nivel).toBe('rojo');
  });
});

describe('horas y ventana', () => {
  const mk = (i: number, extra: Partial<HoraPronostico> = {}): HoraPronostico => ({
    ...buena,
    t: new Date(Date.UTC(2026, 11, 13, 15 + i)).toISOString(),
    ...extra,
  });

  it('la lluvia de una hora suma las 3 siguientes: avisa antes de que llueva', () => {
    const horas = [mk(0), mk(1), mk(2), mk(3, { mm: 3 }), mk(4)];
    const r = evaluarHoras(horas, new Date('2026-12-13T15:20:00Z'));
    expect(r.map((h) => h.nivel)).toEqual(['verde', 'rojo', 'rojo', 'rojo', 'verde']);
  });

  it('arranca en la hora en curso y descarta las pasadas', () => {
    const r = evaluarHoras([mk(-2), mk(-1), mk(0), mk(1)], new Date('2026-12-13T15:30:00Z'));
    expect(r[0]!.t).toBe('2026-12-13T15:00:00.000Z');
    expect(r).toHaveLength(2);
  });

  it('próxima ventana: primer tramo de 2 h o más en verde', () => {
    const horas = evaluarHoras(
      [mk(0, { vientoKmh: 30 }), mk(1), mk(2, { vientoKmh: 30 }), mk(3), mk(4), mk(5)],
      new Date('2026-12-13T15:00:00Z'),
    );
    expect(proximaVentana(horas)).toEqual({
      desde: '2026-12-13T18:00:00.000Z',
      hasta: '2026-12-13T21:00:00.000Z',
    });
    expect(proximaVentana(horas.slice(0, 3))).toBeNull();
  });
});

describe('parseMetnoHoras', () => {
  it('pasa m/s a km/h y descarta entradas sin datos de la hora', () => {
    const r = parseMetnoHoras({
      properties: {
        timeseries: [
          {
            time: '2026-12-13T15:00:00Z',
            data: {
              instant: { details: { air_temperature: 21, relative_humidity: 55, wind_speed: 5 } },
              next_1_hours: { details: { precipitation_amount: 0.4 } },
            },
          },
          {
            time: '2026-12-14T06:00:00Z',
            data: {
              instant: { details: { air_temperature: 15, relative_humidity: 80, wind_speed: 2 } },
              next_6_hours: { details: { precipitation_amount: 1 } },
            },
          },
        ],
      },
    });
    expect(r).toEqual([
      { t: '2026-12-13T15:00:00Z', vientoKmh: 18, humedad: 55, temp: 21, mm: 0.4 },
    ]);
  });
});

const clock = createTestClock('2026-12-13T15:20:00Z');
const forecast = {
  id: 'metno',
  fuente: { nombre: 'MET Noruega', url: 'https://api.met.no/', licencia: 'CC BY 4.0' },
  celdaDe: (p) => ({ lat: Math.round(p.lat * 10) / 10, lng: Math.round(p.lng * 10) / 10 }),
  fetch: vi.fn(async () => []),
  fetchHoras: vi.fn(async () =>
    Array.from({ length: 10 }, (_, i) => ({
      ...buena,
      t: new Date(Date.UTC(2026, 11, 13, 15 + i)).toISOString(),
    })),
  ),
} satisfies ForecastProvider;

describe('GET /campos/:id/pulverizar', () => {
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
    forecast.fetchHoras.mockClear();
    providers.forecast = forecast;
  });
  const get = (cookie: string | undefined, id: string) =>
    inject(app, { method: 'GET', url: `/v1/campos/${id}/pulverizar`, cookie });

  it('exige sesión y acceso al campo', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    expect((await get(undefined, campo.id)).statusCode).toBe(401);
    const otro = await createUser(app);
    expect((await get(await loginAs(app, otro), campo.id)).statusCode).toBeGreaterThanOrEqual(403);
  });

  it('devuelve el semáforo, la ventana y la fuente; un lector también lo ve', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const res = await get(await loginAs(app, lector), campo.id);
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.ahora.nivel).toBe('verde');
    expect(b.horas).toHaveLength(10);
    expect(b.proximaVentana.desde).toBe('2026-12-13T15:00:00.000Z');
    expect(b.fuente.licencia).toBe('CC BY 4.0');
    // segunda consulta: sale del caché de 3 h
    await get(await loginAs(app, lector), campo.id);
    expect(forecast.fetchHoras).toHaveBeenCalledTimes(1);
  });

  it('sin pronóstico responde vacío', async () => {
    providers.forecast = null;
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const b = (await get(await loginAs(app, owner), campo.id)).json();
    expect(b).toEqual({ ahora: null, horas: [], proximaVentana: null, fuente: null });
  });
});
