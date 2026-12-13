import { UuidSchema } from '@campos/shared/ids';
import {
  CreateReporteInput,
  ListReportesQuery,
  UpdateReporteInput,
} from '@campos/shared/moderation';
import type { FastifyPluginAsync } from 'fastify';
import { requireUser } from '../auth/session';
import { requireAdmin } from './admin';
import { createReporte, listReportes, updateReporte } from './service';

const routes: FastifyPluginAsync = async (app) => {
  app.post('/campos/:id/reportes', async (req, reply) => {
    const user = requireUser(req);
    const id = UuidSchema.parse((req.params as { id: string }).id);
    const input = CreateReporteInput.parse(req.body);
    const row = await createReporte(app.db, user.id, id, input, app.clock.now());
    return reply.status(201).send(row);
  });

  app.get('/admin/reportes', async (req) => {
    requireAdmin(req);
    const { status } = ListReportesQuery.parse(req.query);
    return { items: await listReportes(app.db, status) };
  });

  app.patch('/admin/reportes/:id', async (req) => {
    const admin = requireAdmin(req);
    const id = UuidSchema.parse((req.params as { id: string }).id);
    const input = UpdateReporteInput.parse(req.body);
    return updateReporte(app.db, admin.id, id, input, app.clock.now());
  });
};

export default routes;
