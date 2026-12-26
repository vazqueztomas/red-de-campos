import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db/client';
import { createDeps } from './deps';
import { loadDotEnv } from './env';
import { registerClima } from './modules/clima/cron';
import { recordCronRun } from './modules/cron/record';
import { registerWorkers } from './modules/jobs/workers';
import { registerLluviaEstimada } from './modules/lluvia-estimada/cron';
import { registerNdvi } from './modules/ndvi/register';
import { registerPush } from './modules/push/register';
import { registerExpiryCron } from './modules/vencimientos';

/** Cada cuánto se procesa la cola (reintentos y lo que no salió en el diferido). */
const POLL_MS = 30_000;
/** Hora (UTC) del trabajo diario: la misma que `EXPIRY_CRON` (`0 11 * * *`). */
const DAILY_HOUR_UTC = 11;

loadDotEnv();
const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const logError = (e: unknown) => console.error('[jobs]', e);
// Servidor de larga vida (`pnpm dev`, stack local): el procesamiento diferido se dispara y se
// olvida; `createDbJobs` ya captura sus errores.
const deps = createDeps(config, db, { defer: () => {} });
const { jobs } = deps;
await registerWorkers(deps);
const app = await buildApp(deps);
await registerExpiryCron(app);
await registerPush(app);
await registerClima(app);
await registerLluviaEstimada(app);
await registerNdvi(app);

// Sin Vercel Cron: un intervalo procesa la cola y otro dispara `runDaily` una vez por día UTC,
// a partir de las 11:00 (si el proceso arranca más tarde, corre ese mismo día).
let lastDaily: string | undefined;
let busy = false;
async function tick(daily: boolean) {
  if (busy) return;
  busy = true;
  try {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    if (daily && now.getUTCHours() >= DAILY_HOUR_UTC && lastDaily !== today) {
      lastDaily = today;
      const daily = await jobs.runDaily();
      await recordCronRun(db, 'daily', daily.scheduledFailed === 0, { ...daily }, new Date());
      app.log.info({ daily }, 'trabajo diario');
    } else if (!daily) {
      await jobs.processDue();
    }
  } catch (err) {
    logError(err);
  } finally {
    busy = false;
  }
}
const pollTimer = setInterval(() => void tick(false), POLL_MS);
const dailyTimer = setInterval(() => void tick(true), 60_000);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    clearInterval(pollTimer);
    clearInterval(dailyTimer);
    await app.close();
    await jobs.stop();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
