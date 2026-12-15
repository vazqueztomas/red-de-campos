import { eq } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { notifications, pushSubscriptions } from '../../db/schema';
import { pushPayloadFor } from '../push/catalog';
import { enqueuePush } from '../push/enqueue';

/**
 * Inserta una notificación in-app. Con `dedupeKey`, si ya existe una con la misma clave no inserta.
 * Devuelve `true` si insertó, `false` si la deduplicó (el llamador puede saltear el email).
 *
 * Si la persona activó avisos push en algún dispositivo, encola también el push (en la misma
 * transacción que la notificación: si se revierte una, se revierte la otra).
 */
export async function notify(
  tx: DbOrTx,
  userId: string,
  type: string,
  payload: Record<string, unknown>,
  dedupeKey?: string,
): Promise<boolean> {
  const rows = await tx
    .insert(notifications)
    .values({ userId, type, payload, dedupeKey: dedupeKey ?? null })
    .onConflictDoNothing()
    .returning({ id: notifications.id });
  if (rows.length === 0) return false;

  const message = pushPayloadFor(type, payload);
  if (message) {
    const [device] = await tx
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .limit(1);
    if (device) await enqueuePush(tx, userId, type, message);
  }
  return true;
}
