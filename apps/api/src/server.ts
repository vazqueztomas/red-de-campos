import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db/client';
import { createDeps } from './deps';
import { loadDotEnv } from './env';

loadDotEnv();
const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const app = await buildApp(createDeps(config, db));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
