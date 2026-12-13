import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../src/app';
import type { Config } from '../src/config';
import { createDb, type Db } from '../src/db/client';
import { TEMPLATE_DB, urlFor, workerDbName } from './db-names';

const closers: Array<() => Promise<void>> = [];
let workerReady: Promise<string> | undefined;

/** Crea (una vez por worker) campos_test_<VITEST_POOL_ID> clonada de campos_template. */
export function ensureWorkerDb(): Promise<string> {
  workerReady ??= (async () => {
    const name = workerDbName();
    const admin = new pg.Client({ connectionString: urlFor('postgres') });
    await admin.connect();
    try {
      const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
      if (exists.rowCount === 0) {
        for (let attempt = 0; ; attempt++) {
          try {
            await admin.query(`CREATE DATABASE "${name}" TEMPLATE "${TEMPLATE_DB}"`);
            break;
          } catch (err) {
            // 55006: el template está en uso por otro CREATE DATABASE concurrente
            if ((err as { code?: string }).code !== '55006' || attempt > 20) throw err;
            await new Promise((r) => setTimeout(r, 100 + attempt * 50));
          }
        }
      }
    } finally {
      await admin.end();
    }
    return urlFor(name);
  })();
  return workerReady;
}

export function testConfig(databaseUrl: string): Config {
  return {
    NODE_ENV: 'test',
    PORT: 0,
    DATABASE_URL: databaseUrl,
    WEB_ORIGIN: 'http://localhost:3000',
    ALLOWED_ORIGINS: ['http://localhost:3000'],
    MAIL_DRIVER: 'console',
    STORAGE_DRIVER: 'local',
    TERMS_VERSION: '2026-12',
    MAIL_OUTBOX_DIR: '.mail-outbox',
    UPLOADS_DIR: '.uploads',
  };
}

/** Pool de la base del worker (compartido por todas las apps de test del archivo). */
export async function getTestDb() {
  const url = await ensureWorkerDb();
  const handle = createDb(url);
  closers.push(() => handle.pool.end());
  return handle;
}

export async function buildTestApp(
  opts: { setup?: (app: FastifyInstance) => void | Promise<void> } = {},
) {
  const url = await ensureWorkerDb();
  const { db, pool } = createDb(url);
  const app = await buildApp({ config: testConfig(url), db, clock: { now: () => new Date() } });
  await opts.setup?.(app);
  app.addHook('onClose', async () => {
    await pool.end();
  });
  await app.ready();
  return app;
}

/** TRUNCATE … CASCADE de todas las tablas de la app (se llama en beforeEach). */
export async function resetDb(db: Db) {
  const { rows } = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'spatial_ref_sys'`,
  );
  if (rows.length === 0) return;
  const list = rows.map((r) => `"${r.tablename}"`).join(', ');
  await db.execute(sql.raw(`TRUNCATE ${list} RESTART IDENTITY CASCADE`));
}
