import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cultivosCampana, lluvias, lotes } from '../../src/db/schema';
import type { Celda, ClimaProvider, DiaClima } from '../../src/modules/clima/provider';
import { NASA_POWER_FUENTE } from '../../src/modules/clima/provider';
import { addDays } from '../../src/modules/clima/series';
import { addMember, createCampo, createUser, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from '../helpers';

const fake: ClimaProvider = {
  id: 'fake',
  fuente: NASA_POWER_FUENTE,
  celdaDe: (p) => ({ lat: Math.round(p.lat * 2) / 2, lng: Math.round(p.lng / 0.625) * 0.625 }),
  async fetchDaily(_celda: Celda, desde, hasta) {
    const out: DiaClima[] = [];
    for (let f = desde; f <= hasta; f = addDays(f, 1)) {
      out.push({
        fecha: f,
        lluviaMm: 2,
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
  const { registerClima } = await import('../../src/modules/clima/cron');
  await registerClima(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  jobsOf(app).clear();
});

const get = (cookie: string | null, url: string) =>
  inject(app, { method: 'GET', url, ...(cookie ? { cookie } : {}) });

async function setup() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  const cookie = await loginAs(app, owner);
  return { owner, campo, cookie };
}

describe('GET /campos/:id/comparar', () => {
  it('exige sesión y acceso a los datos completos', async () => {
    const { campo } = await setup();
    expect((await get(null, `/v1/campos/${campo.id}/comparar`)).statusCode).toBe(401);
    const otro = await createUser(app);
    const res = await get(await loginAs(app, otro), `/v1/campos/${campo.id}/comparar`);
    expect(res.statusCode).toBe(403);
  });

  it('valida las campañas pedidas', async () => {
    const { campo, cookie } = await setup();
    const res = await get(cookie, `/v1/campos/${campo.id}/comparar?campanas=hola`);
    expect(res.statusCode).toBe(400);
    const muchas = await get(
      cookie,
      `/v1/campos/${campo.id}/comparar?campanas=2020/21,2021/22,2022/23,2023/24,2024/25`,
    );
    expect(muchas.statusCode).toBe(400);
  });

  it('primera consulta sin historia: "cargando", campañas sin total y sin normal', async () => {
    const { campo, cookie } = await setup();
    const res = await get(cookie, `/v1/campos/${campo.id}/comparar`);
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.estado).toBe('cargando');
    expect(b.campanaActual).toBe('2026/27');
    expect(b.campanas.map((c: { campana: string }) => c.campana)).toEqual([
      '2026/27',
      '2025/26',
      '2024/25',
    ]);
    expect(b.normal).toBeNull();
    expect(b.campanas[1].totalMm).toBeNull();
  });

  it('compara campañas con lo cargado a mano, la estimación, el normal y los cultivos del lote', async () => {
    const { campo, cookie } = await setup();
    await get(cookie, `/v1/campos/${campo.id}/comparar`); // crea la celda y encola
    await jobsOf(app).runPending('clima_sync');

    // 100 mm cargados el 15/10/2025 (campaña 2025/26) en el campo
    await app.db.insert(lluvias).values({ campoId: campo.id, fecha: '2025-10-15', mm: 100 });
    const [lote] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
    await app.db.insert(cultivosCampana).values([
      {
        loteId: lote.id,
        campana: '2025/26',
        cultivo: 'soja',
        fechaSiembra: '2025-10-10',
        fechaCosecha: '2025-10-19',
        rindeKgHa: 3400,
      },
      { loteId: lote.id, campana: '2024/25', cultivo: 'maíz', rindeKgHa: 9000 },
    ]);

    const res = await get(cookie, `/v1/campos/${campo.id}/comparar?campanas=2025/26,2024/25`);
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.estado).toBe('ok');
    const [a, p] = b.campanas;
    expect(a.campana).toBe('2025/26');
    expect(a.totalMm).toBe(365 * 2 - 2 + 100);
    expect(a.diasEstimados).toBe(364);
    expect(a.parcial).toBe(false);
    expect(a.mensual).toHaveLength(12);
    expect(a.mensual[3]).toEqual({ mes: '2025-10', mm: 31 * 2 - 2 + 100 });
    expect(p.totalMm).toBe(365 * 2);
    // Normal con solo estimación: 2 mm por día
    expect(b.normal.campanas).toBeGreaterThanOrEqual(3);
    expect(b.normal.totalMm).toBeGreaterThan(700);
    expect(b.disponibles[0]).toBe('2026/27');

    expect(b.lotes).toHaveLength(1);
    const cs = b.lotes[0].cultivos;
    expect(cs).toHaveLength(2);
    const soja = cs.find((c: { cultivo: string }) => c.cultivo === 'soja');
    // 10 días de ciclo: 9 estimados (2 mm) + 1 cargado (100 mm)
    expect(soja).toMatchObject({ rindeKgHa: 3400, cicloMm: 9 * 2 + 100, cicloEstimado: true });
    const maiz = cs.find((c: { cultivo: string }) => c.cultivo === 'maíz');
    expect(maiz).toMatchObject({ cicloMm: null });
  });

  it('un lector con acceso vigente también puede comparar', async () => {
    const { owner: _o, campo } = await setup();
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const res = await get(await loginAs(app, lector), `/v1/campos/${campo.id}/comparar`);
    expect(res.statusCode).toBe(200);
  });
});
