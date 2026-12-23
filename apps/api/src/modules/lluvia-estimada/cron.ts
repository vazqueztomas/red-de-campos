import type { FastifyInstance } from 'fastify';
import { LLUVIA_SYNC, sincronizarChirps, sincronizarEstaciones } from './service';

export const LLUVIA_DAILY = 'lluvia_estimada_daily';
const CRON = '30 11 * * *';

async function sincronizar(app: Pick<FastifyInstance, 'db' | 'clock' | 'log'>) {
  // Cada fuente falla por separado: si INTA no responde, CHIRPS igual se completa.
  try {
    await sincronizarEstaciones(app.db);
  } catch (e) {
    app.log.warn({ err: e }, 'lluvia_estimada: falló INTA SIGA');
  }
  await sincronizarChirps(app.db, app.clock.now());
}

/** Procesador de `lluvia_estimada_sync` y cron diario: estaciones de INTA y celdas de CHIRPS. */
export async function registerLluviaEstimada(
  app: Pick<FastifyInstance, 'db' | 'jobs' | 'clock' | 'log'>,
) {
  await app.jobs.work(LLUVIA_SYNC, () => sincronizar(app));
  await app.jobs.schedule(LLUVIA_DAILY, CRON, () => sincronizar(app));
}
