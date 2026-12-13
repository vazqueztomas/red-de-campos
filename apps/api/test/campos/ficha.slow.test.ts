import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recalcularAcumulados } from '../../src/modules/lluvias/acumulados';
import { createCampo, createUser, inject, loginAs } from '../factories';
import { buildTestApp, resetDb } from '../helpers';

// @slow: campo con 10 lotes, 3000 lluvias y 50 análisis; p95 de la ficha < 200 ms. Correr con SLOW=1.
const REQUESTS = 60;

let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp();
  await resetDb(app.db);
}, 120_000);
afterAll(async () => {
  await resetDb(app.db);
  await app.close();
});

describe('ficha: rendimiento', () => {
  it('p95 < 200 ms con 10 lotes, 3000 lluvias y 50 análisis', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const cookie = await loginAs(app, owner);
    await app.db.execute(sql`
      INSERT INTO lotes (campo_id, name, superficie_ha)
      SELECT ${campo.id}::uuid, 'Lote ' || g, 20 + g FROM generate_series(1, 9) g`);
    await app.db.execute(sql`
      INSERT INTO cultivos_campana (lote_id, campana, cultivo, fecha_siembra)
      SELECT id, ${'2026/27'}, 'soja', '2026-11-01' FROM lotes WHERE campo_id = ${campo.id}::uuid`);
    await app.db.execute(sql`
      INSERT INTO analisis_suelo (campo_id, lote_id, fecha, ph, mo_pct, p_ppm, otros, created_by)
      SELECT ${campo.id}::uuid, l.id, (DATE '2026-12-01' - (n * 20)), 6 + random(), 3, 15,
             '{"zn":{"valor":1.2,"unidad":"ppm"}}'::jsonb, ${owner.id}::uuid
      FROM (SELECT id, row_number() OVER () AS r FROM lotes WHERE campo_id = ${campo.id}::uuid) l,
           generate_series(1, 5) n`);
    await app.db.execute(sql`
      INSERT INTO lluvias (campo_id, fecha, mm, created_by)
      SELECT ${campo.id}::uuid, (DATE '2026-12-10' - g), 1 + floor(random()*40), ${owner.id}::uuid
      FROM generate_series(0, 2999) g`);
    await recalcularAcumulados(
      app.db,
      campo.id,
      null,
      Array.from({ length: 3000 }, (_, g) => {
        const d = new Date(Date.UTC(2026, 11, 10) - g * 86_400_000);
        return d.toISOString().slice(0, 10);
      }),
    );
    await app.db.execute(sql`ANALYZE`);

    const url = `/v1/campos/${campo.id}/ficha`;
    const warm = await inject(app, { method: 'GET', url, cookie } as never);
    expect(warm.statusCode).toBe(200);
    expect(warm.json().lotes).toHaveLength(10);
    expect(warm.json().ultimoAnalisisPorLote).toHaveLength(10);
    expect(warm.json().ultimasLluvias).toHaveLength(60);

    const times: number[] = [];
    for (let i = 0; i < REQUESTS; i++) {
      const t0 = performance.now();
      const res = await inject(app, { method: 'GET', url, cookie } as never);
      times.push(performance.now() - t0);
      expect(res.statusCode).toBe(200);
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.ceil(times.length * 0.95) - 1]!;
    console.log(
      `ficha: p50=${times[Math.floor(times.length / 2)]!.toFixed(1)}ms p95=${p95.toFixed(1)}ms max=${times.at(-1)!.toFixed(1)}ms`,
    );
    expect(p95).toBeLessThan(200);
  }, 120_000);
});
