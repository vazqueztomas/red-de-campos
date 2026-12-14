import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { count, eq, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDb } from '../../src/db/client';
import { assertResetAllowed } from '../../src/db/reset';
import {
  accessRequests,
  analisisSuelo,
  campoMembers,
  campos,
  cultivosCampana,
  lluviaAcumulados,
  lluvias,
  lotes,
  users,
} from '../../src/db/schema';
import { runSeed, SEED_PASSWORD, SEED_USERS } from '../../src/db/seed';
import { verifyPassword } from '../../src/modules/auth/password';
import { TEMPLATE_DB, urlFor, WORKER_DB_PREFIX } from '../db-names';

const SEED_DB = `${WORKER_DB_PREFIX}seed`;

/** Base propia (clonada del template): las demás suites dejan usuarios en la base del worker. */
async function getTestDb() {
  const admin = new pg.Client({ connectionString: urlFor('postgres') });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${SEED_DB}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${SEED_DB}" TEMPLATE "${TEMPLATE_DB}"`);
  } finally {
    await admin.end();
  }
  return createDb(urlFor(SEED_DB));
}

const NOW = new Date('2026-12-13T12:00:00Z');

async function counts(db: Awaited<ReturnType<typeof getTestDb>>['db']) {
  const n = async (t: PgTable) => (await db.select({ c: count() }).from(t))[0]!.c;
  return {
    users: await n(users),
    campos: await n(campos),
    lotes: await n(lotes),
    cultivos: await n(cultivosCampana),
    lluvias: await n(lluvias),
    acumulados: await n(lluviaAcumulados),
    suelo: await n(analisisSuelo),
    requests: await n(accessRequests),
    members: await n(campoMembers),
  };
}

describe('seed de desarrollo', () => {
  it('crea los datos esperados, es consistente e idempotente', async () => {
    const { db, pool } = await getTestDb();
    try {
      const first = await runSeed(db, { now: NOW });
      expect(first).toEqual({ users: 3, campos: 5 });
      const c1 = await counts(db);

      expect(c1.users).toBe(3);
      expect(c1.campos).toBe(5);
      expect(c1.suelo).toBe(2);
      expect(c1.requests).toBe(1);
      expect(c1.members).toBe(5 + 2); // 5 responsables + 2 accesos del muestreador (El Ombú, La Esperanza)
      expect(c1.lluvias).toBeGreaterThan(100);
      expect(c1.cultivos).toBeGreaterThan(10);

      // usuarios verificados con la contraseña del e2e
      for (const u of Object.values(SEED_USERS)) {
        const [row] = await db.select().from(users).where(eq(users.email, u.email));
        expect(row?.emailVerifiedAt).not.toBeNull();
        expect(await verifyPassword(row!.passwordHash, SEED_PASSWORD)).toBe(true);
      }
      const [admin] = await db.select().from(users).where(eq(users.email, 'admin@campos.test'));
      expect(admin?.isAdmin).toBe(true);

      // location_public presente y distinta de la real
      const sameLoc = await db.execute(
        sql`SELECT count(*)::int AS c FROM campos WHERE location_public IS NULL OR ST_Equals(location::geometry, location_public::geometry)`,
      );
      expect(sameLoc.rows[0]!.c).toBe(0);

      // lotes con polígonos en al menos 2 campos
      const poly = await db.execute(
        sql`SELECT count(DISTINCT campo_id)::int AS c FROM lotes WHERE geom IS NOT NULL`,
      );
      expect(poly.rows[0]!.c).toBeGreaterThanOrEqual(2);

      // acumulados consistentes: el total de cada año = suma de las lluvias de ese año
      const incons = await db.execute(sql`
      SELECT count(*)::int AS c FROM lluvia_acumulados a
      WHERE a.periodo_tipo = 'anio' AND a.mm_total <> COALESCE((
        SELECT SUM(l.mm) FROM lluvias l
        WHERE l.campo_id = a.campo_id
          AND l.pluviometro_id IS NOT DISTINCT FROM a.pluviometro_id
          AND to_char(l.fecha, 'YYYY') = a.periodo), 0)`);
      expect(incons.rows[0]!.c).toBe(0);

      // el acceso vence en la ventana [3d, 4d) del job de aviso
      const [m] = await db
        .select({ e: campoMembers.expiresAt })
        .from(campoMembers)
        .where(sql`${campoMembers.expiresAt} IS NOT NULL`);
      const dias = (m!.e!.getTime() - NOW.getTime()) / 86_400_000;
      expect(dias).toBeGreaterThanOrEqual(3);
      expect(dias).toBeLessThan(4);

      // segunda corrida: nada se duplica
      await runSeed(db, { now: NOW });
      expect(await counts(db)).toEqual(c1);
    } finally {
      await pool.end();
    }
  }, 120_000);

  it('las credenciales coinciden con las del e2e web', () => {
    const src = readFileSync(resolve(__dirname, '../../../web/e2e/seed-users.ts'), 'utf8');
    expect(src).toContain(`'${SEED_PASSWORD}'`);
    for (const u of Object.values(SEED_USERS)) expect(src).toContain(`'${u.email}'`);
  });

  it('db:reset aborta en producción y fuera de localhost', () => {
    expect(() => assertResetAllowed('postgres://u:p@localhost:5432/x', 'production')).toThrow();
    expect(() => assertResetAllowed('postgres://u:p@db.example.com:5432/x', 'development')).toThrow(
      /localhost/,
    );
    expect(() => assertResetAllowed(undefined, 'development')).toThrow();
    expect(() =>
      assertResetAllowed('postgres://u:p@localhost:5432/x', 'development'),
    ).not.toThrow();
  });
});
