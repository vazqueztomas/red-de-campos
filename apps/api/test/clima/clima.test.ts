import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { climaCeldas, climaDiario } from '../../src/db/schema';
import { CLIMA_DAILY } from '../../src/modules/clima/cron';
import type { Celda, ClimaProvider, DiaClima } from '../../src/modules/clima/provider';
import { NASA_POWER_FUENTE } from '../../src/modules/clima/provider';
import { addDays } from '../../src/modules/clima/series';
import { CLIMA_SYNC } from '../../src/modules/clima/service';
import { addMember, createCampo, createUser, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from '../helpers';

/** Proveedor fake: 2 mm por día, y 15 mm los días 10 de cada mes. Registra lo pedido. */
const pedidos: Array<{ celda: Celda; desde: string; hasta: string }> = [];
const fake: ClimaProvider = {
  id: 'fake',
  fuente: NASA_POWER_FUENTE,
  celdaDe: (p) => ({ lat: Math.round(p.lat * 2) / 2, lng: Math.round(p.lng / 0.625) * 0.625 }),
  async fetchDaily(celda, desde, hasta) {
    pedidos.push({ celda, desde, hasta });
    const out: DiaClima[] = [];
    for (let f = desde; f <= hasta; f = addDays(f, 1)) {
      out.push({
        fecha: f,
        lluviaMm: f.endsWith('-10') ? 15 : 2,
        tmax: 30,
        tmin: 14,
        humedadSuperficial: 0.4,
        humedadRaices: 0.5,
      });
    }
    return out;
  },
};

const clock = createTestClock('2026-12-13T15:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp({ clock, deps: { clima: fake } });
  // `registerClima` lo llama el punto de entrada; en los tests se registra acá.
  const { registerClima } = await import('../../src/modules/clima/cron');
  await registerClima(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  jobsOf(app).clear();
  pedidos.length = 0;
  clock.set('2026-12-13T15:00:00Z');
});

const get = (cookie: string, url: string) => inject(app, { method: 'GET', url, cookie });

async function setup() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  return { owner, campo, cookie: await loginAs(app, owner) };
}

describe('GET /campos/:id/clima', () => {
  it('primera consulta: crea la celda, encola la sincronización y responde "cargando"', async () => {
    const { campo, cookie } = await setup();
    const res = await get(cookie, `/v1/campos/${campo.id}/clima`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      estado: 'cargando',
      serie: [],
      fuente: { nombre: 'NASA POWER' },
    });
    expect(jobsOf(app).enqueued(CLIMA_SYNC)).toHaveLength(1);

    await jobsOf(app).runPending(CLIMA_SYNC);
    expect(pedidos).toHaveLength(1);
    // 10 años hacia atrás hasta ayer (en Argentina).
    expect(pedidos[0]).toMatchObject({ desde: '2016-12-13', hasta: '2026-12-12' });
    // Se pide el centro de la celda (sobre la ubicación pública), no la ubicación del campo.
    expect(pedidos[0].celda.lat % 0.5).toBe(-0);
    const [celda] = await app.db.select().from(climaCeldas);
    expect(celda.hasta).toBe('2026-12-12');

    // Repetir la consulta el mismo día no vuelve a encolar.
    const again = await get(
      cookie,
      `/v1/campos/${campo.id}/clima?agrupar=mes&desde=2026-11-01&hasta=2026-11-30`,
    );
    expect(again.json()).toMatchObject({ estado: 'ok', actualizadoHasta: '2026-12-12' });
    expect(again.json().serie).toEqual([
      expect.objectContaining({
        periodo: '2026-11',
        lluviaMm: 73,
        diasEstimados: 30,
        lluviaPluviometroMm: null,
      }),
    ]);
    expect(jobsOf(app).enqueued(CLIMA_SYNC)).toHaveLength(1);
  });

  it('combina con los pluviómetros: la carga manda y el resto queda como estimado', async () => {
    const { campo, cookie } = await setup();
    await get(cookie, `/v1/campos/${campo.id}/clima`);
    await jobsOf(app).runPending(CLIMA_SYNC);
    await inject(app, {
      method: 'PUT',
      url: `/v1/campos/${campo.id}/lluvias/${randomUUID()}`,
      payload: { fecha: '2026-11-10', mm: 40 },
      cookie,
    });
    const res = await get(
      cookie,
      `/v1/campos/${campo.id}/clima?agrupar=dia&desde=2026-11-09&hasta=2026-11-11`,
    );
    expect(res.json().incluyePluviometros).toBe(true);
    expect(
      res
        .json()
        .serie.map((d: { lluviaMm: number; diasEstimados: number }) => [
          d.lluviaMm,
          d.diasEstimados,
        ]),
    ).toEqual([
      [2, 1],
      [40, 0],
      [2, 1],
    ]);
  });

  it('sin acceso: solo el dato regional; campo oculto: 404; sin sesión: 401', async () => {
    const { owner, campo, cookie } = await setup();
    await get(cookie, `/v1/campos/${campo.id}/clima`);
    await jobsOf(app).runPending(CLIMA_SYNC);
    await inject(app, {
      method: 'PUT',
      url: `/v1/campos/${campo.id}/lluvias/${randomUUID()}`,
      payload: { fecha: '2026-11-10', mm: 40 },
      cookie,
    });
    const otro = await createUser(app);
    const otroCookie = await loginAs(app, otro);
    const res = await get(
      otroCookie,
      `/v1/campos/${campo.id}/clima?agrupar=dia&desde=2026-11-10&hasta=2026-11-10`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().incluyePluviometros).toBe(false);
    expect(res.json().serie[0]).toMatchObject({
      lluviaMm: 15,
      lluviaPluviometroMm: null,
      diasPluviometro: 0,
    });
    // Nada de la respuesta delata la ubicación del campo.
    const body = JSON.stringify(res.json());
    expect(body).not.toContain(String(campo.location.coordinates[1]).slice(0, 6));

    const oculto = await createCampo(app, owner, { name: 'Oculto' });
    await inject(app, {
      method: 'PATCH',
      url: `/v1/campos/${oculto.id}`,
      payload: { hidden: true },
      cookie,
    });
    const hiddenRes = await get(otroCookie, `/v1/campos/${oculto.id}/clima`);
    expect(hiddenRes.statusCode).toBe(404);
    expect(
      (await inject(app, { method: 'GET', url: `/v1/campos/${campo.id}/clima` })).statusCode,
    ).toBe(401);

    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const lr = await get(
      await loginAs(app, lector),
      `/v1/campos/${campo.id}/clima?agrupar=dia&desde=2026-11-10&hasta=2026-11-10`,
    );
    expect(lr.json().serie[0]).toMatchObject({ lluviaMm: 40, lluviaPluviometroMm: 40 });
  });

  it('valida el rango', async () => {
    const { campo, cookie } = await setup();
    expect(
      (await get(cookie, `/v1/campos/${campo.id}/clima?desde=2026-12-01&hasta=2026-11-01`))
        .statusCode,
    ).toBe(400);
    expect(
      (await get(cookie, `/v1/campos/${campo.id}/clima?desde=1990-01-01&hasta=2026-11-01`)).json()
        .error.code,
    ).toBe('range_too_large');
    expect((await get(cookie, `/v1/campos/${campo.id}/clima?agrupar=anio`)).statusCode).toBe(400);
  });
});

describe('GET /campos/:id/clima/resumen', () => {
  it('condiciones previas: ventanas, normal, última lluvia fuerte y humedad', async () => {
    const { campo, cookie } = await setup();
    await get(cookie, `/v1/campos/${campo.id}/clima/resumen`);
    await jobsOf(app).runPending(CLIMA_SYNC);
    const res = await get(cookie, `/v1/campos/${campo.id}/clima/resumen?fecha=2026-12-12`);
    expect(res.statusCode).toBe(200);
    const r = res.json();
    expect(r.ventanas[0]).toMatchObject({
      dias: 7,
      lluviaMm: 27,
      diasEstimados: 7,
      lluviaNormalMm: 27,
    });
    expect(r.ventanas[1].dias).toBe(30);
    expect(r.ultimaLluviaFuerte).toBe('2026-12-10');
    expect(r.diasDesdeLluviaFuerte).toBe(2);
    expect(r.tmediaProm30).toBe(22);
    expect(r.humedadSuperficial).toEqual({ actual: 0.4, hace30Dias: 0.4 });
  });
});

describe('sincronización diaria', () => {
  it('el cron encola las celdas viejas y la sync pide solo los últimos días', async () => {
    const { campo, cookie } = await setup();
    await get(cookie, `/v1/campos/${campo.id}/clima`);
    await jobsOf(app).runPending(CLIMA_SYNC);
    clock.set('2026-12-15T15:00:00Z');
    await jobsOf(app).runScheduled(CLIMA_DAILY);
    await jobsOf(app).runPending(CLIMA_SYNC);
    expect(pedidos.at(-1)).toMatchObject({ desde: '2026-12-02', hasta: '2026-12-14' });
    const [celda] = await app.db.select().from(climaCeldas);
    expect(celda.hasta).toBe('2026-12-14');
    const n = await app.db.select().from(climaDiario).where(eq(climaDiario.celdaId, celda.id));
    expect(n.length).toBeGreaterThan(3600);
  });
});

describe('relleno automático', () => {
  it('crear un campo encola la sincronización de su celda; moverlo, la de la nueva', async () => {
    const owner = await createUser(app);
    const cookie = await loginAs(app, owner);
    const { GEO, ensureGeo } = await import('../factories');
    await ensureGeo(app);
    const res = await inject(app, {
      method: 'POST',
      url: '/v1/campos',
      cookie,
      payload: {
        name: 'Mercedes',
        countryCode: 'AR',
        area1Id: GEO.buenosAires,
        area2Id: GEO.pergamino,
        localidad: 'Mercedes',
        location: { lat: -34.7, lng: -59.55 },
        superficieHa: 100,
      },
    });
    expect(res.statusCode).toBe(201);
    expect(jobsOf(app).enqueued(CLIMA_SYNC)).toHaveLength(1);
    await jobsOf(app).runPending(CLIMA_SYNC);
    expect(pedidos).toHaveLength(1);

    const patch = await inject(app, {
      method: 'PATCH',
      url: `/v1/campos/${res.json().id}`,
      cookie,
      payload: { location: { lat: -37.3, lng: -59.1 } },
    });
    expect(patch.statusCode).toBe(200);
    expect(jobsOf(app).enqueued(CLIMA_SYNC)).toHaveLength(2);
    // Ya con datos: la primera consulta responde "ok", sin esperar.
    await jobsOf(app).runPending(CLIMA_SYNC);
    const clima = await get(cookie, `/v1/campos/${res.json().id}/clima`);
    expect(clima.json().estado).toBe('ok');
  });
});
