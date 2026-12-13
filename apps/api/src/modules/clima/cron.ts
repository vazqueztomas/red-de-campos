import type { FastifyInstance } from 'fastify';
import { CLIMA_SYNC, type ClimaSyncJob, listStaleCeldas, requestSync, syncCelda } from './service';

export const CLIMA_DAILY = 'clima_daily';
/** Informativo: el disparo real es `jobs.runDaily()` (Vercel Cron, una vez por día). */
const CLIMA_CRON = '0 11 * * *';

/**
 * Registra el procesador de `clima_sync` y el cron diario que encola la sincronización de cada
 * celda consultada alguna vez. Lo invoca el punto de entrada (`server.ts` o el de Vercel).
 */
export async function registerClima(app: Pick<FastifyInstance, 'db' | 'jobs' | 'clock' | 'clima'>) {
  await app.jobs.work<ClimaSyncJob>(CLIMA_SYNC, async ({ celdaId }) => {
    await syncCelda(app.db, app.clima, celdaId, app.clock.now());
  });
  await app.jobs.schedule(CLIMA_DAILY, CLIMA_CRON, async () => {
    const now = app.clock.now();
    for (const c of await listStaleCeldas(app.db, now)) await requestSync(app.jobs, c, now);
  });
}
