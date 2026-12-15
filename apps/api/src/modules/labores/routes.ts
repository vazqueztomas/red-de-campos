import { UuidSchema } from '@campos/shared/ids';
import { LaboresQuery, LaborInput } from '@campos/shared/labores';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { deleteLabor, listLabores, upsertLabor } from './service';

const CampoParams = z.object({ id: UuidSchema });
const LaborParams = z.object({ id: UuidSchema, laborId: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  // Idempotente: el cliente genera el UUID, así que reenviar desde la cola offline no duplica.
  app.put('/campos/:id/labores/:laborId', async (req, reply) => {
    const user = requireUser(req);
    const { id, laborId } = LaborParams.parse(req.params);
    const input = LaborInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const { labor, created } = await upsertLabor(app.db, {
      userId: user.id,
      campoId: id,
      laborId,
      input,
    });
    if (created) app.track(user.id, id, 'labor_creada');
    return reply.status(created ? 201 : 200).send(labor);
  });

  // Quien tiene acceso completo al campo las ve; nunca entran en la vista pública.
  app.get('/campos/:id/labores', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = LaboresQuery.parse(req.query);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.read_full', now);
    return listLabores(app.db, id, q, now);
  });

  app.delete('/campos/:id/labores/:laborId', async (req, reply) => {
    const user = requireUser(req);
    const { id, laborId } = LaborParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    await deleteLabor(app.db, id, laborId);
    return reply.status(204).send();
  });
};

export default routes;
