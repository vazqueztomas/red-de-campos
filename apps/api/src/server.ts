import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db/client';
import { createDeps } from './deps';
import { loadDotEnv } from './env';
import type { PgBossJobs } from './modules/jobs/pgboss';
import { registerWorkers } from './modules/jobs/workers';
import { registerExpiryCron } from './modules/vencimientos';

loadDotEnv();
const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const deps = createDeps(config, db);
const jobs = deps.jobs as PgBossJobs;
await jobs.start();
await registerWorkers(deps);
const app = await buildApp(deps);
await registerExpiryCron(app);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    await jobs.stop();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
