import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  analisisSuelo,
  cultivosCampana,
  labores,
  lluvias,
  lotes,
  novedades,
  visitas,
} from '../../src/db/schema';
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

const get = (cookie: string, url: string) => inject(app, { method: 'GET', url, cookie });

async function conDatos() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  const cookie = await loginAs(app, owner);
  const [l1] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
  await app.db.update(lotes).set({ superficieHa: 100, name: 'Norte' }).where(eq(lotes.id, l1.id));
  const [l2] = await app.db
    .insert(lotes)
    .values({ campoId: campo.id, name: 'Sur', superficieHa: 50 })
    .returning();
  await app.db.insert(cultivosCampana).values([
    { loteId: l1.id, campana: '2025/26', cultivo: 'soja', rindeKgHa: 3000 },
    { loteId: l2.id, campana: '2025/26', cultivo: 'soja', rindeKgHa: 4500 },
    { loteId: l2.id, campana: '2024/25', cultivo: 'maíz', rindeKgHa: 9000 },
  ]);
  const lab = (loteId: string, tipo: string, estado: string, fecha: string) => ({
    id: randomUUID(),
    campoId: campo.id,
    loteId,
    campana: '2025/26',
    tipo,
    estado,
    fecha,
  });
  await app.db
    .insert(labores)
    .values([
      lab(l1.id, 'siembra', 'hecha', '2025-10-10'),
      lab(l1.id, 'cosecha', 'planificada', '2026-04-10'),
      lab(l2.id, 'siembra', 'hecha', '2025-10-12'),
      lab(l2.id, 'aplicacion', 'hecha', '2025-11-12'),
    ]);
  await app.db.insert(analisisSuelo).values([
    { campoId: campo.id, loteId: l1.id, fecha: '2025-06-01', ph: 6.1, moPct: 3.1 },
    { campoId: campo.id, loteId: l1.id, fecha: '2025-12-01', ph: 6.4, moPct: 3.3 },
  ]);
  await app.db.insert(novedades).values({
    campoId: campo.id,
    loteId: l1.id,
    authorId: owner.id,
    fecha: '2025-11-01',
    texto: 'granizo',
  });
  await app.db.insert(visitas).values({
    id: randomUUID(),
    campoId: campo.id,
    loteId: l1.id,
    authorId: owner.id,
    visitadaAt: new Date('2025-11-05T15:00:00Z'),
  });
  return { owner, campo, cookie, l1, l2 };
}

describe('comparar: actividad por campaña', () => {
  it('suma labores, visitas, novedades, análisis y rinde ponderado por superficie', async () => {
    const { campo, cookie } = await conDatos();
    const res = await get(cookie, `/v1/campos/${campo.id}/comparar?campanas=2025/26,2024/25`);
    expect(res.statusCode, res.body).toBe(200);
    const [a, p] = res.json().actividad;
    expect(a.campana).toBe('2025/26');
    expect(a.laboresHechas).toEqual({ siembra: 2, aplicacion: 1 });
    expect(a.laboresPlanificadas).toBe(1);
    expect(a).toMatchObject({ visitas: 1, novedades: 1, analisisSuelo: 1, lotesConCultivo: 2 });
    expect(a.haSembradas).toBe(150);
    // (3000*100 + 4500*50) / 150 = 3500
    expect(a.rindePromedioKgHa).toBe(3500);
    expect(a.porCultivo).toEqual([{ cultivo: 'soja', lotes: 2, ha: 150, rindeKgHa: 3500 }]);
    expect(p.porCultivo[0]).toMatchObject({ cultivo: 'maíz', ha: 50, rindeKgHa: 9000 });
    expect(p.visitas).toBe(0);
  });

  it('un lector solo cuenta sus propias visitas', async () => {
    const { campo, owner: _o } = await conDatos();
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const res = await get(
      await loginAs(app, lector),
      `/v1/campos/${campo.id}/comparar?campanas=2025/26`,
    );
    expect(res.json().actividad[0].visitas).toBe(0);
  });
});

describe('GET /campos/:id/comparar/lotes', () => {
  it('compara lotes: ficha, rotación, suelo (último y anterior) y actividad', async () => {
    const { campo, cookie, l1, l2 } = await conDatos();
    const res = await get(
      cookie,
      `/v1/campos/${campo.id}/comparar/lotes?ids=${l1.id},${l2.id}&campana=2025/26`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.campana).toBe('2025/26');
    expect(b.lotesDisponibles).toHaveLength(2);
    const [n, s] = b.lotes;
    expect(n).toMatchObject({
      nombre: 'Norte',
      superficieHa: 100,
      analisisTotal: 2,
      laboresPlanificadas: 1,
      visitas: 1,
      novedades: 1,
    });
    expect(n.sueloUltimo).toMatchObject({ fecha: '2025-12-01', ph: 6.4 });
    expect(n.sueloAnterior).toMatchObject({ fecha: '2025-06-01', ph: 6.1 });
    expect(n.laboresHechas).toEqual({ siembra: 1 });
    expect(s.sueloUltimo).toBeNull();
    expect(s.laboresHechas).toEqual({ siembra: 1, aplicacion: 1 });
    expect(s.historial.map((h: { campana: string }) => h.campana)).toEqual(['2025/26', '2024/25']);
    expect(s.cultivos[0]).toMatchObject({ cultivo: 'soja', rindeKgHa: 4500 });
  });

  it('valida: lote ajeno 404, más de 4 lotes 400, sin acceso 403', async () => {
    const { campo, cookie } = await conDatos();
    expect(
      (await get(cookie, `/v1/campos/${campo.id}/comparar/lotes?ids=${randomUUID()}`)).statusCode,
    ).toBe(404);
    const cinco = Array.from({ length: 5 }, () => randomUUID()).join(',');
    expect(
      (await get(cookie, `/v1/campos/${campo.id}/comparar/lotes?ids=${cinco}`)).statusCode,
    ).toBe(400);
    const otro = await createUser(app);
    expect(
      (await get(await loginAs(app, otro), `/v1/campos/${campo.id}/comparar/lotes`)).statusCode,
    ).toBe(403);
  });
});

describe('GET /me/comparar-campos', () => {
  it('compara mis campos en una campaña y rechaza campos ajenos', async () => {
    const { owner, campo, cookie } = await conDatos();
    const campo2 = await createCampo(app, owner, { name: 'Otro campo' });
    await app.db.insert(lluvias).values({ campoId: campo.id, fecha: '2025-10-15', mm: 100 });
    // primera consulta: crea celdas y encola; luego sincroniza
    await get(cookie, `/v1/me/comparar-campos?ids=${campo.id},${campo2.id}&campana=2025/26`);
    await jobsOf(app).runPending('clima_sync');
    const res = await get(
      cookie,
      `/v1/me/comparar-campos?ids=${campo.id},${campo2.id}&campana=2025/26`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const b = res.json();
    expect(b.campana).toBe('2025/26');
    expect(b.disponibles).toHaveLength(2);
    const c1 = b.campos.find((c: { campoId: string }) => c.campoId === campo.id);
    expect(c1).toMatchObject({ cantLotes: 2, haTotales: 150 });
    expect(c1.lluvia.totalMm).toBe(365 * 2 - 2 + 100);
    expect(c1.actividad.rindePromedioKgHa).toBe(3500);
    const c2 = b.campos.find((c: { campoId: string }) => c.campoId === campo2.id);
    expect(c2.lluvia.totalMm).toBe(365 * 2);

    const ajeno = await createCampo(app, await createUser(app));
    const no = await get(cookie, `/v1/me/comparar-campos?ids=${ajeno.id}`);
    expect(no.statusCode).toBe(403);
  });
});
