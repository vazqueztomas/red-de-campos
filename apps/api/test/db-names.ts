// Nombres de bases de test. DATABASE_URL_TEST apunta al servidor; las bases se derivan de ahí.
export const TEST_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://campos:campos@localhost:5432/campos_test';

export const TEMPLATE_DB = 'campos_template';
export const WORKER_DB_PREFIX = 'campos_test_';

export function urlFor(database: string): string {
  const u = new URL(TEST_URL);
  u.pathname = `/${database}`;
  return u.toString();
}

export function workerDbName(): string {
  return `${WORKER_DB_PREFIX}${process.env.VITEST_POOL_ID ?? '0'}`;
}
