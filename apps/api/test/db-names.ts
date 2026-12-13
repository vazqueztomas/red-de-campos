// Nombres de bases de test. DATABASE_URL_TEST apunta al servidor; las bases se derivan de ahí.
export const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://campos:campos@localhost:5432/campos_test';

// TEST_DB_NS aísla las bases de test cuando varios agentes comparten un mismo Postgres
// (ej. TEST_DB_NS=a3 -> campos_template_a3, campos_test_a3_<worker>). Vacío por defecto.
const NS = process.env.TEST_DB_NS ? `_${process.env.TEST_DB_NS.replace(/[^a-z0-9]/gi, '')}` : '';
export const TEMPLATE_DB = `campos_template${NS}`;
export const WORKER_DB_PREFIX = `campos_test${NS}_`;

export function urlFor(database: string): string {
  const u = new URL(TEST_URL);
  u.pathname = `/${database}`;
  return u.toString();
}

export function workerDbName(): string {
  return `${WORKER_DB_PREFIX}${process.env.VITEST_POOL_ID ?? '0'}`;
}
