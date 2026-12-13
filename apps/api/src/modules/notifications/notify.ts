import type { DbOrTx } from '../../db/client';
import { notifications } from '../../db/schema';

/**
 * Inserta una notificación in-app. Con `dedupeKey`, si ya existe una con la misma clave no inserta.
 * Devuelve `true` si insertó, `false` si la deduplicó (el llamador puede saltear el email).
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
  return rows.length > 0;
}
