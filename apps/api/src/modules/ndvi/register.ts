import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NDVI_SYNC, sincronizarNdvi } from './service';

const Data = z.object({ loteId: z.string().uuid() });

/** Procesador del job `ndvi_sync`: baja las imágenes nuevas de un lote y calcula su NDVI. */
export async function registerNdvi(
  app: Pick<FastifyInstance, 'db' | 'jobs' | 'clock' | 'log' | 'config'>,
) {
  if (app.config.NDVI_PROVIDER === 'off') return;
  await app.jobs.work(NDVI_SYNC, async (data) => {
    const { loteId } = Data.parse(data);
    const r = await sincronizarNdvi(app.db, loteId, app.clock.now());
    // Quedaron imágenes por procesar (el tope por corrida es chico): sigue en otro job.
    if (r.pendientes > 0) {
      await app.jobs.enqueue(
        NDVI_SYNC,
        { loteId },
        { singletonKey: `ndvi:${loteId}:cont:${Date.now()}`, retryLimit: 2 },
      );
    }
  });
}
