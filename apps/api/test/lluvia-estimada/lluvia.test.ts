import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chirpsCeldas, chirpsDiario, estacionesLluviaDiario } from '../../src/db/schema';
import { chirpsUrl, pixelDe } from '../../src/modules/lluvia-estimada/chirps';
import { registerLluviaEstimada } from '../../src/modules/lluvia-estimada/cron';
import {
  estimarLluvia,
  LLUVIA_SYNC,
  sincronizarChirps,
  sincronizarEstaciones,
} from '../../src/modules/lluvia-estimada/service';
import { createCampo, createUser, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from '../helpers';
import { fakeTiff, fetchConRango } from './fake-tiff';

const clock = createTestClock('2026-12-23T15:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp({ clock });
  await registerLluviaEstimada(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  jobsOf(app).clear();
  clock.set('2026-12-23T15:00:00Z');
});

const dia = (i: number) => new Date(Date.UTC(2026, 10, 23 + i)).toISOString().slice(0, 10);

/** Respuesta de INTA SIGA con 30 días (23/11 al 22/12): Alfonso (cerca), Ferre, Miramar (roto). */
function intaFetch(overrides: Record<string, (i: number) => number> = {}): typeof fetch {
  const estaciones = [
    {
      id: 236,
      nombre: 'Alfonso - EEA Pergamino',
      provincia: 'Buenos Aires',
      latitud: -33.91,
      longitud: -60.84,
      visible: true,
    },
    {
      id: 238,
      nombre: 'Ferre - EEA Pergamino',
      provincia: 'Buenos Aires',
      latitud: -34.1,
      longitud: -61.14,
      visible: true,
    },
    {
      id: 240,
      nombre: 'Miramar',
      provincia: 'Buenos Aires',
      latitud: -38.15,
      longitud: -57.99,
      visible: true,
    },
    {
      id: 999,
      nombre: 'Sin coordenadas válidas',
      provincia: 'X',
      latitud: 0,
      longitud: 0,
      visible: true,
    },
  ];
  const f: Record<number, (i: number) => number> = {
    236: (i) => (i === 29 ? 22.5 : 1),
    238: (i) => (i === 29 ? 11.5 : 1),
    240: () => 25,
    ...Object.fromEntries(Object.entries(overrides).map(([k, v]) => [Number(k), v])),
  };
  const datos = Object.entries(f).flatMap(([id, g]) =>
    Array.from({ length: 30 }, (_, i) => ({
      id: Number(id) * 1000 + i,
      idEstacion: Number(id),
      fecha: `${dia(i)}T00:00:00Z[UTC]`,
      precipitacion: g(i),
    })),
  );
  return (async (url: string | URL) => {
    const u = String(url);
    return Response.json(u.includes('param_type=estacion&') ? estaciones : datos);
  }) as unknown as typeof fetch;
}

describe('sincronizarEstaciones', () => {
  it('guarda estaciones con dato (descarta las de fuera de Argentina) y es idempotente', async () => {
    const r = await sincronizarEstaciones(app.db, intaFetch());
    expect(r.estaciones).toBe(3);
    await sincronizarEstaciones(app.db, intaFetch());
    expect(await app.db.select().from(estacionesLluviaDiario)).toHaveLength(90);
  });
});

describe('estimarLluvia', () => {
  it('interpola las estaciones cercanas e ignora el sensor roto', async () => {
    await sincronizarEstaciones(app.db, intaFetch());
    const r = await estimarLluvia(app.db, { lat: -33.89, lng: -60.57 }, '2026-12-21', '2026-12-22');
    const d = r.dias.get('2026-12-22')!;
    expect(d.origen).toBe('estaciones');
    expect(d.estaciones).toBe(2); // Miramar (roto y lejos) no entra
    expect(d.mm).toBeGreaterThan(11.5);
    expect(d.mm).toBeLessThan(22.5);
    expect(d.distanciaMinKm).toBeLessThan(d.distanciaMaxKm as number);
    expect(r.dias.get('2026-12-21')!.mm).toBe(1);
    expect(r.cubreDesde).toBe('2026-11-23');
  });

  it('sin estaciones a ≤ 100 km usa CHIRPS: registra la celda y completa solo lo publicado', async () => {
    await sincronizarEstaciones(app.db, intaFetch());
    const punto = { lat: -27.5, lng: -60.7 }; // Chaco: sin estaciones en la muestra
    const p = pixelDe(punto.lat, punto.lng);
    expect((await estimarLluvia(app.db, punto, '2026-12-10', '2026-12-16')).dias.size).toBe(0);
    const [celda] = await app.db.select().from(chirpsCeldas);
    expect(celda).toMatchObject({ lat: p.lat, lng: p.lng });

    // El 14/12 y el 15/12 están publicados; el 16/12 todavía no (404).
    const files = {
      [chirpsUrl('2026-12-14')]: fakeTiff([{ row: p.row, col: p.col, mm: 12.3 }]),
      [chirpsUrl('2026-12-15')]: fakeTiff([{ row: p.row, col: p.col, mm: 0 }]),
    };
    const r = await sincronizarChirps(app.db, clock.now(), fetchConRango(files), async () => {});
    expect(r.dias).toBe(2);
    const est = await estimarLluvia(app.db, punto, '2026-12-10', '2026-12-16');
    expect(est.dias.get('2026-12-14')).toMatchObject({ mm: 12.3, origen: 'satelite' });
    expect(est.dias.get('2026-12-16')).toBeUndefined();
    expect(await app.db.select().from(chirpsDiario)).toHaveLength(2);
  });
});

describe('GET /campos/:id/clima con estaciones', () => {
  it('la lluvia estimada sale de INTA, informa la fuente y pide la sincronización si hace falta', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const cookie = await loginAs(app, owner);
    // Sin datos de estaciones: se encola la sincronización.
    await inject(app, { method: 'GET', url: `/v1/campos/${campo.id}/clima`, cookie });
    expect(jobsOf(app).enqueued(LLUVIA_SYNC)).toHaveLength(1);

    await sincronizarEstaciones(app.db, intaFetch());
    jobsOf(app).clear();
    const res = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/clima?agrupar=dia&desde=2026-12-21&hasta=2026-12-22`,
      cookie,
    });
    const body = res.json();
    expect(body.lluvia).toMatchObject({
      origen: 'estaciones',
      estaciones: 2,
      fuente: { nombre: expect.stringContaining('INTA') },
    });
    expect(body.serie.map((s: { diasEstimados: number }) => s.diasEstimados)).toEqual([1, 1]);
    expect(body.serie[1].lluviaMm).toBeGreaterThan(11);
    // Hay datos de hace menos de 2 días: no se vuelve a pedir.
    expect(jobsOf(app).enqueued(LLUVIA_SYNC)).toHaveLength(0);
  });
});
