import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, ensureGeo, GEO, inject, loginAs } from './factories';
import { buildTestApp, resetDb } from './helpers';

// @slow: 50k campos al azar en Argentina; p95 de 100 búsquedas < 150 ms. Correr con SLOW=1.
const N = 50_000;
const SEARCHES = 100;

let app: Awaited<ReturnType<typeof buildTestApp>>;

beforeAll(async () => {
  app = await buildTestApp();
  await resetDb(app.db);
  await ensureGeo(app);
}, 120_000);
afterAll(async () => {
  await resetDb(app.db);
  await app.close();
});

describe('búsqueda: rendimiento', () => {
  it(`p95 de ${SEARCHES} búsquedas < 150 ms con ${N} campos`, async () => {
    const user = await createUser(app);
    const cookie = await loginAs(app, user);
    await app.db.execute(sql`
      INSERT INTO campos (name, country_code, area1_id, area2_id, localidad, location, location_public, superficie_ha, created_by)
      SELECT
        (ARRAY['La','El','Don','San','Santa','Los','Las'])[1 + floor(random()*7)::int] || ' ' ||
        (ARRAY['Unión','Esperanza','Paraíso','Tapera','Ombú','Quebracho','Carolina','Fortuna','Estrella','Perseverancia'])[1 + floor(random()*10)::int] || ' ' || g,
        'AR', ${GEO.buenosAires}::uuid, ${GEO.pergamino}::uuid,
        (ARRAY['Pergamino','Río Cuarto','Venado Tuerto','Rafaela','Junín','Bahía Blanca','Salta'])[1 + floor(random()*7)::int],
        p.pt, p.pt, 100 + floor(random()*2000), ${user.id}::uuid
      FROM generate_series(1, ${N}) g,
      LATERAL (SELECT ST_SetSRID(ST_MakePoint(-73.6 + random()*20, -55 + random()*33), 4326)::geography AS pt) p
    `);
    await app.db.execute(sql`ANALYZE campos`);

    const words = [
      'union',
      'esperanza',
      'paraiso',
      'tapera',
      'quebracho',
      'estrella',
      'rio cuarto',
      'santa',
    ];
    const times: number[] = [];
    const byKind: Record<string, number[]> = { texto: [], cerca: [], ambos: [] };
    for (let i = 0; i < SEARCHES; i++) {
      // mezcla: texto, cerca de mí, y ambos
      const kind = i % 3;
      const query: Record<string, string | number> = {};
      if (kind !== 1) query.q = words[i % words.length]!;
      if (kind !== 0) {
        query.lat = -40 + Math.random() * 15;
        query.lng = -70 + Math.random() * 12;
        query.radiusKm = kind === 1 ? 100 : 200;
      }
      // el rate limit es de 60/min: usamos usuarios distintos
      const c = i < 50 ? cookie : await loginAs(app, await createUser(app));
      const t0 = performance.now();
      const res = await inject(app, {
        method: 'GET',
        url: '/v1/search/campos',
        query: query as never,
        cookie: c,
      });
      const dt = performance.now() - t0;
      times.push(dt);
      byKind[['texto', 'cerca', 'ambos'][kind]!]!.push(dt);
      expect(res.statusCode).toBe(200);
    }
    times.sort((a, b) => a - b);
    const p = (q: number) => times[Math.min(times.length - 1, Math.ceil(q * times.length) - 1)]!;
    console.log(
      `[search.slow] n=${N} p50=${p(0.5).toFixed(1)}ms p95=${p(0.95).toFixed(1)}ms max=${times.at(-1)!.toFixed(1)}ms`,
    );
    for (const [k, v] of Object.entries(byKind)) {
      v.sort((a, b) => a - b);
      console.log(
        `[search.slow] ${k}: n=${v.length} median=${v[Math.floor(v.length / 2)]!.toFixed(1)}ms max=${v.at(-1)!.toFixed(1)}ms`,
      );
    }
    expect(p(0.95)).toBeLessThan(150);
  }, 300_000);
});
