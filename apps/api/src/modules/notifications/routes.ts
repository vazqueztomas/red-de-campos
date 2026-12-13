import { MarkNotificationsReadInput, NotificationsQuery } from '@campos/shared/notifications';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { notifications } from '../../db/schema';
import { requireUser } from '../auth/session';

const routes: FastifyPluginAsync = async (app) => {
  // GET /v1/notifications?unread=true&limit=50
  app.get('/notifications', async (req) => {
    const user = requireUser(req);
    const { unread, limit } = NotificationsQuery.parse(req.query);
    const rows = await app.db
      .select({
        id: notifications.id,
        type: notifications.type,
        payload: notifications.payload,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(
        and(eq(notifications.userId, user.id), unread ? isNull(notifications.readAt) : undefined),
      )
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit);
    const [{ n } = { n: 0 }] = await app.db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
    return {
      items: rows.map((r) => ({
        ...r,
        readAt: r.readAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      unreadCount: n,
    };
  });

  // POST /v1/notifications/read { ids } | { all: true }
  app.post('/notifications/read', async (req) => {
    const user = requireUser(req);
    const input = MarkNotificationsReadInput.parse(req.body);
    const mine = and(eq(notifications.userId, user.id), isNull(notifications.readAt));
    const updated = await app.db
      .update(notifications)
      .set({ readAt: app.clock.now() })
      .where('ids' in input ? and(mine, inArray(notifications.id, input.ids)) : mine)
      .returning({ id: notifications.id });
    return { updated: updated.length };
  });
};

export default routes;
