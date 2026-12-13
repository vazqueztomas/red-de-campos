import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadDotEnv } from '../env';
import { runMigrations } from './migrate';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** Lanza si el reset no es seguro: producción o una base que no es local. */
export function assertResetAllowed(url: string | undefined, nodeEnv = process.env.NODE_ENV): void {
  if (nodeEnv === 'production') throw new Error('db:reset no corre con NODE_ENV=production');
  if (!url) throw new Error('Falta DATABASE_URL');
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`db:reset solo corre contra localhost (DATABASE_URL apunta a ${host})`);
  }
}

/** Vacía los esquemas `public` y `drizzle`, migra y siembra. */
export async function resetDb(url: string): Promise<void> {
  assertResetAllowed(url);
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await pool.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
    await pool.query('CREATE SCHEMA public');
  } finally {
    await pool.end();
  }
  await runMigrations(url);
}

// `pnpm db:reset`
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadDotEnv();
  try {
    assertResetAllowed(process.env.DATABASE_URL);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
  await resetDb(process.env.DATABASE_URL as string);
  const { createDb } = await import('./client');
  const { runSeed } = await import('./seed');
  const { db, pool } = createDb(process.env.DATABASE_URL as string);
  try {
    const r = await runSeed(db);
    console.log(`Base reiniciada y sembrada: ${r.users} usuarios, ${r.campos} campos`);
  } finally {
    await pool.end();
  }
}
