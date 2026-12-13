import { DEMO_EMAIL_DOMAIN } from '@campos/shared/demo';
import { sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../../db/client';
import { campos, usageEvents, users } from '../../db/schema';

const DEMO_LIKE = `%@${DEMO_EMAIL_DOMAIN}`;

export type Track = (userId: string | null, campoId: string | null, type: string) => Promise<void>;

/**
 * Registro de métricas (append-only). No bloqueante: si falla, loguea y sigue.
 * El llamador NO necesita hacer await (la promesa nunca rechaza); los tests sí pueden.
 * Disponible en las rutas como `app.track(userId, campoId, type)`.
 * Lo que hacen las cuentas demo o pasa en campos demo NO se registra (no ensucia las métricas).
 */
export function createTrack(db: Db, log?: Pick<FastifyBaseLogger, 'error'>): Track {
  return async (userId, campoId, type) => {
    try {
      await db.execute(sql`
        INSERT INTO ${usageEvents} (user_id, campo_id, type)
        SELECT ${userId}::uuid, ${campoId}::uuid, ${type}
        WHERE NOT EXISTS (
          SELECT 1 FROM ${users} u WHERE u.id = ${userId}::uuid AND u.email LIKE ${DEMO_LIKE}
        ) AND NOT EXISTS (
          SELECT 1 FROM ${campos} c JOIN ${users} cu ON cu.id = c.created_by
          WHERE c.id = ${campoId}::uuid AND cu.email LIKE ${DEMO_LIKE}
        )
      `);
    } catch (err) {
      log?.error({ err, type }, 'usage track failed');
    }
  };
}
