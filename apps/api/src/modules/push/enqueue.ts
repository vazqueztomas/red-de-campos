import type { PushPayload } from '@campos/shared/push';
import { sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { jobs } from '../../db/schema';
import { groupOf } from './catalog';

export const SEND_PUSH = 'send_push';

export interface SendPushJob extends PushPayload {
  userId: string;
  /** Define a qué grupo de preferencias pertenece (`catalog.TYPE_GROUP`). */
  type: string;
}

export interface EnqueuePushOptions {
  /** Evita encolar dos veces el mismo aviso (por usuario + clave). */
  dedupeKey?: string;
  /** No antes de este instante (p. ej. un recordatorio a las 18:00). */
  runAt?: Date;
}

/**
 * Encola un aviso push para una persona. Es la API para quien quiera avisar sin pasar por la
 * campanita (p. ej. el recordatorio de "cargá la lluvia"): se inserta en la cola `jobs`, por lo
 * que dentro de una transacción es atómico con el resto. Quien lo envía respeta las preferencias
 * (`type` → grupo; un `type` desconocido cae en `recordatorios`), descarta cuentas demo y
 * suspendidas, y no hace nada si la persona no activó avisos en ningún dispositivo.
 *
 * Si es una notificación que también debe verse en la app, usar `notify()`: ya encola el push.
 */
export async function enqueuePush(
  tx: DbOrTx,
  userId: string,
  type: string,
  message: PushPayload,
  opts: EnqueuePushOptions = {},
): Promise<void> {
  const data: SendPushJob = { userId, type, ...message };
  await tx
    .insert(jobs)
    .values({
      name: SEND_PUSH,
      data,
      maxAttempts: 3,
      ...(opts.runAt ? { runAt: opts.runAt } : {}),
      singletonKey: opts.dedupeKey ? `${userId}:${opts.dedupeKey}` : null,
    })
    .onConflictDoNothing({
      target: [jobs.name, jobs.singletonKey],
      where: sql`${jobs.singletonKey} IS NOT NULL`,
    });
}

export { groupOf };
