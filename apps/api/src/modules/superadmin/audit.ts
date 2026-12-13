import { desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../../db/client';
import { adminAudit, users } from '../../db/schema';

export interface AuditEntry {
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown>;
}

/**
 * Registra una acción del super admin en `admin_audit` y en el log (`superadmin.<acción>`).
 * Se espera (await): si no se puede auditar, la acción falla.
 */
export async function audit(
  app: FastifyInstance,
  req: FastifyRequest,
  actorId: string | null,
  entry: AuditEntry,
) {
  app.log.warn(
    { superadmin: true, actorId, ...entry, details: undefined },
    `superadmin.${entry.action}`,
  );
  await app.db.insert(adminAudit).values({
    actorId,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    details: entry.details ?? {},
    ip: req.ip ?? null,
    createdAt: app.clock.now(),
  });
}

export async function listAudit(db: Db, opts: { limit: number; offset: number }) {
  const items = await db
    .select({
      id: adminAudit.id,
      action: adminAudit.action,
      targetType: adminAudit.targetType,
      targetId: adminAudit.targetId,
      details: adminAudit.details,
      ip: adminAudit.ip,
      createdAt: adminAudit.createdAt,
      actorId: adminAudit.actorId,
      actorEmail: users.email,
    })
    .from(adminAudit)
    .leftJoin(users, eq(users.id, adminAudit.actorId))
    .orderBy(desc(adminAudit.createdAt), desc(adminAudit.id))
    .limit(opts.limit)
    .offset(opts.offset);
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(adminAudit)) as [
    { n: number },
  ];
  return { items, total: n };
}
