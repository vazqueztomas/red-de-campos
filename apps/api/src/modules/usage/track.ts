import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../../db/client';
import { usageEvents } from '../../db/schema';

export type Track = (userId: string | null, campoId: string | null, type: string) => Promise<void>;

/**
 * Registro de métricas (append-only). No bloqueante: si falla, loguea y sigue.
 * El llamador NO necesita hacer await (la promesa nunca rechaza); los tests sí pueden.
 * Disponible en las rutas como `app.track(userId, campoId, type)`.
 */
export function createTrack(db: Db, log?: Pick<FastifyBaseLogger, 'error'>): Track {
  return async (userId, campoId, type) => {
    try {
      await db.insert(usageEvents).values({ userId, campoId, type });
    } catch (err) {
      log?.error({ err, type }, 'usage track failed');
    }
  };
}
