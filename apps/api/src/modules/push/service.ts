import { isDemoEmail } from '@campos/shared/demo';
import {
  PUSH_GROUPS,
  type PushGroup,
  type PushPreferencesInput,
  type PushStateDto,
  type PushSubscribeInput,
} from '@campos/shared/push';
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { pushPreferences, pushSubscriptions, users } from '../../db/schema';
import { groupOf } from './catalog';
import type { SendPushJob } from './enqueue';
import type { PushSender } from './sender';

/** Errores transitorios seguidos tras los cuales se descarta la suscripción. */
const MAX_FAILURES = 5;
/** Tope de dispositivos por cuenta (evita llenar la tabla desde una sola cuenta). */
export const MAX_DEVICES = 10;

export async function getPreferences(db: Db, userId: string): Promise<Record<PushGroup, boolean>> {
  const [row] = await db.select().from(pushPreferences).where(eq(pushPreferences.userId, userId));
  return Object.fromEntries(PUSH_GROUPS.map((g) => [g, row?.groups[g] !== false])) as Record<
    PushGroup,
    boolean
  >;
}

export async function getState(
  db: Db,
  userId: string,
  sender: PushSender | null,
): Promise<PushStateDto> {
  const [{ n } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return {
    configured: sender !== null,
    publicKey: sender?.publicKey ?? null,
    devices: n,
    groups: await getPreferences(db, userId),
  };
}

/** Alta idempotente por endpoint: si el endpoint era de otra cuenta, pasa a la actual. */
export async function subscribe(
  db: Db,
  userId: string,
  input: PushSubscribeInput,
): Promise<'ok' | 'too_many'> {
  const [{ n } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  const [existing] = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(
      and(eq(pushSubscriptions.endpoint, input.endpoint), eq(pushSubscriptions.userId, userId)),
    );
  if (!existing && n >= MAX_DEVICES) return 'too_many';
  await db
    .insert(pushSubscriptions)
    .values({
      userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: input.userAgent ?? null,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        userAgent: input.userAgent ?? null,
        failures: 0,
        lastError: null,
      },
    });
  return 'ok';
}

export async function unsubscribe(db: Db, userId: string, endpoint: string): Promise<void> {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function setPreferences(
  db: Db,
  userId: string,
  input: PushPreferencesInput,
): Promise<Record<PushGroup, boolean>> {
  const current = await getPreferences(db, userId);
  const groups = { ...current, ...input };
  await db
    .insert(pushPreferences)
    .values({ userId, groups })
    .onConflictDoUpdate({ target: pushPreferences.userId, set: { groups } });
  return groups;
}

export interface DeliverResult {
  sent: number;
  skipped: 'no_user' | 'preference' | 'no_devices' | null;
}

/**
 * Entrega un aviso a todos los dispositivos de la persona. Respeta el grupo apagado, no manda a
 * cuentas demo ni suspendidas y borra los dispositivos que ya no existen (404/410). Tira un error
 * (y la cola reintenta) solo si no llegó a ningún dispositivo por fallas transitorias.
 */
export async function deliverPush(
  db: Db,
  sender: PushSender,
  job: SendPushJob,
  now: Date,
): Promise<DeliverResult> {
  const [user] = await db
    .select({ email: users.email, suspendedAt: users.suspendedAt })
    .from(users)
    .where(eq(users.id, job.userId));
  if (!user || user.suspendedAt || isDemoEmail(user.email)) return { sent: 0, skipped: 'no_user' };

  const prefs = await getPreferences(db, job.userId);
  if (!prefs[groupOf(job.type)]) return { sent: 0, skipped: 'preference' };

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, job.userId));
  if (subs.length === 0) return { sent: 0, skipped: 'no_devices' };

  const payload = JSON.stringify({
    title: job.title,
    body: job.body,
    url: job.url,
    ...(job.tag ? { tag: job.tag } : {}),
  });

  let sent = 0;
  let transient = 0;
  let lastError = '';
  for (const s of subs) {
    const r = await sender.send({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, payload);
    if (r.ok) {
      sent++;
      await db
        .update(pushSubscriptions)
        .set({ failures: 0, lastError: null, lastSentAt: now })
        .where(eq(pushSubscriptions.id, s.id));
    } else if (r.gone) {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
    } else {
      transient++;
      lastError = r.error;
      if (s.failures + 1 >= MAX_FAILURES) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      } else {
        await db
          .update(pushSubscriptions)
          .set({ failures: s.failures + 1, lastError: r.error.slice(0, 300) })
          .where(eq(pushSubscriptions.id, s.id));
      }
    }
  }
  if (sent === 0 && transient > 0) throw new Error(`push: no se pudo entregar (${lastError})`);
  return { sent, skipped: null };
}
