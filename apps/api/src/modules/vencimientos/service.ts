import { and, eq, gte, isNull, lt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { campoMembers, campos, users } from '../../db/schema';
import { notify } from '../notifications/notify';

export const EXPIRY_NOTICES = 'expiry_notices';
/** 08:00 ART (UTC-3) = 11:00 UTC. */
export const EXPIRY_CRON = '0 11 * * *';

const DAY_MS = 86_400_000;

export interface ExpiryNoticesResult {
  /** Memberships en la ventana now+3d .. now+4d. */
  found: number;
  /** Avisos nuevos (notificación + email). */
  notified: number;
}

/**
 * Avisa a quienes tienen un acceso que vence entre now()+3d (inclusive) y now()+4d (exclusive), y
 * de nuevo entre now()+1d y now()+2d.
 * Idempotente por (campo, usuario, fecha de vencimiento) con `dedupe_key`: si la notificación ya
 * existía, no se vuelve a mandar el email.
 */
export async function runExpiryNotices(
  app: Pick<FastifyInstance, 'db' | 'jobs' | 'clock'>,
): Promise<ExpiryNoticesResult> {
  // Primer aviso a 3 días y un último recordatorio a 1 día (cada uno con su `dedupe_key`).
  const tres = await noticesForWindow(app, 3);
  const uno = await noticesForWindow(app, 1);
  return { found: tres.found + uno.found, notified: tres.notified + uno.notified };
}

async function noticesForWindow(
  app: Pick<FastifyInstance, 'db' | 'jobs' | 'clock'>,
  days: 1 | 3,
): Promise<ExpiryNoticesResult> {
  const now = app.clock.now();
  const from = new Date(now.getTime() + days * DAY_MS);
  const to = new Date(now.getTime() + (days + 1) * DAY_MS);

  const rows = await app.db
    .select({
      campoId: campoMembers.campoId,
      campoName: campos.name,
      userId: campoMembers.userId,
      email: users.email,
      expiresAt: campoMembers.expiresAt,
    })
    .from(campoMembers)
    .innerJoin(campos, eq(campos.id, campoMembers.campoId))
    .innerJoin(users, eq(users.id, campoMembers.userId))
    .where(
      and(
        gte(campoMembers.expiresAt, from),
        lt(campoMembers.expiresAt, to),
        isNull(campos.deletedAt),
      ),
    );

  let notified = 0;
  for (const r of rows) {
    if (!r.expiresAt) continue;
    const expiresAt = r.expiresAt.toISOString();
    const inserted = await notify(
      app.db,
      r.userId,
      'access_expiring',
      {
        campoId: r.campoId,
        campoName: r.campoName,
        expiresAt,
        // La ficha pública del campo; desde ahí se hace "Pedí una extensión".
        extensionUrl: `/campos/${r.campoId}`,
        message: `Tu acceso a ${r.campoName} vence pronto. Pedí una extensión desde la ficha del campo.`,
      },
      days === 3
        ? `expiring:${r.campoId}:${r.userId}:${expiresAt}`
        : `expiring1d:${r.campoId}:${r.userId}:${expiresAt}`,
    );
    if (!inserted) continue;
    await app.jobs.enqueue('send_email', {
      template: 'access_expiring',
      to: r.email,
      data: { campoName: r.campoName, campoId: r.campoId, expiresAt },
    });
    notified++;
  }
  return { found: rows.length, notified };
}

/**
 * Registra el cron diario. Lo invoca el punto de entrada (`server.ts` o el de Vercel); lo dispara
 * `jobs.runDaily()` (`GET /v1/cron/daily` desde Vercel Cron, o el reloj de `server.ts`).
 */
export async function registerExpiryCron(app: Pick<FastifyInstance, 'db' | 'jobs' | 'clock'>) {
  await app.jobs.schedule(EXPIRY_NOTICES, EXPIRY_CRON, async () => {
    await runExpiryNotices(app);
  });
}
