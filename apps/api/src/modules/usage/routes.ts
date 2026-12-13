import { UsageSummaryQuery } from '@campos/shared/moderation';
import type { FastifyPluginAsync } from 'fastify';
import { requireAdmin } from '../moderation/admin';
import { usageSummary } from './summary';

const DAY_MS = 24 * 3600 * 1000;

const routes: FastifyPluginAsync = async (app) => {
  app.get('/admin/usage/summary', async (req) => {
    requireAdmin(req);
    const q = UsageSummaryQuery.parse(req.query);
    const raw = req.query as { hasta?: string };
    const now = app.clock.now();
    // Una fecha sola ("2026-12-31") incluye ese día completo.
    const hastaExcl = q.hasta
      ? new Date(q.hasta.getTime() + (/^\d{4}-\d{2}-\d{2}$/.test(raw.hasta ?? '') ? DAY_MS : 0))
      : new Date(now.getTime() + 1);
    const desde = q.desde ?? new Date(now.getTime() - 30 * DAY_MS);
    return usageSummary(app.db, desde, hastaExcl);
  });
};

export default routes;
