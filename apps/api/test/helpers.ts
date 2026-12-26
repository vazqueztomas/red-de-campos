import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { type AppDeps, buildApp } from '../src/app';
import type { Clock } from '../src/clock';
import type { Config } from '../src/config';
import { createDb, type Db } from '../src/db/client';
import { createFakeJobs, type FakeJobs } from '../src/modules/jobs';
import { createConsoleMailer, type OutboxMail } from '../src/modules/mailer';
import { createLocalStorage } from '../src/modules/storage/local';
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
    API_ORIGIN: 'http://localhost:3001',
    STORAGE_SIGNING_SECRET: 'test-secret',
    FORECAST_PROVIDER: 'off',
    NDVI_PROVIDER: 'off',
  };
}

/** Pool de la base del worker (compartido por todas las apps de test del archivo). */
export async function getTestDb() {
  const url = await ensureWorkerDb();
  const handle = createDb(url);
  closers.push(() => handle.pool.end());
  return handle;
}

export interface TestClock extends Clock {
  set(d: Date | string): void;
  advance(ms: number): void;
}

/** Reloj controlable para tests (arranca en la hora real). */
export function createTestClock(start: Date | string = new Date()): TestClock {
  let t = new Date(start).getTime();
  return {
    now: () => new Date(t),
    set: (d) => {
      t = new Date(d).getTime();
    },
    advance: (ms) => {
      t += ms;
    },
  };
}

export interface BuildTestAppOptions {
  /** Registrar rutas extra antes de `ready()` (para tests de infraestructura). */
  setup?: (app: FastifyInstance) => void | Promise<void>;
  clock?: Clock;
  /** Pisar valores de la config de test (p. ej. `CRON_SECRET`). */
  config?: Partial<Config>;
  /** Reemplazar dependencias (mailer, storage, jobs...). */
  deps?: Partial<Omit<AppDeps, 'config' | 'db'>>;
}

/**
 * App de test sobre la base del worker. Por defecto: jobs fake (`jobsOf(app)`), mailer `console`
 * escribiendo en un directorio temporal propio (`readOutbox(app)`), storage local en un temporal.
 */
export async function buildTestApp(opts: BuildTestAppOptions = {}) {
  const url = await ensureWorkerDb();
  const { db, pool } = createDb(url);
  const root = mkdtempSync(join(tmpdir(), 'campos-test-'));
  const config = {
    ...testConfig(url),
    MAIL_OUTBOX_DIR: join(root, 'mail-outbox'),
    UPLOADS_DIR: join(root, 'uploads'),
    ...opts.config,
  };
  const clock = opts.clock ?? { now: () => new Date() };
  const app = await buildApp({
    config,
    db,
    clock,
    mailer: createConsoleMailer(config.MAIL_OUTBOX_DIR, () => clock.now()),
    storage: createLocalStorage({
      dir: config.UPLOADS_DIR,
      apiOrigin: config.API_ORIGIN,
      secret: config.STORAGE_SIGNING_SECRET,
      now: () => clock.now(),
    }),
    jobs: createFakeJobs(),
    ...opts.deps,
  });
  await opts.setup?.(app);
  app.addHook('onClose', async () => {
    await pool.end();
    rmSync(root, { recursive: true, force: true });
  });
  await app.ready();
  return app;
}

/** Los jobs fake de la app de test (`enqueued('send_email')`, `runPending()`...). */
export function jobsOf(app: FastifyInstance): FakeJobs {
  return app.jobs as FakeJobs;
}

/** Emails escritos por el mailer `console` de la app de test, del más viejo al más nuevo. */
export function readOutbox(app: FastifyInstance): OutboxMail[] {
  const dir = app.config.MAIL_OUTBOX_DIR;
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as OutboxMail);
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
