import pg from 'pg';
import { runMigrations } from '../src/db/migrate';
import { TEMPLATE_DB, urlFor, WORKER_DB_PREFIX } from './db-names';

async function dropWorkerDbs(admin: pg.Client) {
  const { rows } = await admin.query<{ datname: string }>(
    'SELECT datname FROM pg_database WHERE datname LIKE $1',
    [`${WORKER_DB_PREFIX.replace(/_/g, '\\_')}%`],
  );
  for (const { datname } of rows) {
    await admin.query(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
  }
}

// Migra UNA vez campos_template; cada worker de Vitest clona su propia base desde ahí.
export default async function setup() {
  const admin = new pg.Client({ connectionString: urlFor('postgres') });
  await admin.connect();
  try {
    await dropWorkerDbs(admin);
    await admin.query(`DROP DATABASE IF EXISTS "${TEMPLATE_DB}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${TEMPLATE_DB}"`);
  } finally {
    await admin.end();
  }
  await runMigrations(urlFor(TEMPLATE_DB));

  return async () => {
    const a = new pg.Client({ connectionString: urlFor('postgres') });
    await a.connect();
    try {
      await dropWorkerDbs(a);
    } finally {
      await a.end();
    }
  };
}
