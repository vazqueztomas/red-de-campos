import { UuidSchema } from '@campos/shared/ids';
import { VisitaInput, VisitasQuery } from '@campos/shared/visitas';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { authorize, MATRIX } from '../access/authorize';
import { requireUser } from '../auth/session';
import {
  canEdit,
  getVisitaRow,
  listMisVisitas,
  listVisitasCampo,
  ocultarVisita,
  upsertVisita,
} from './service';

const CampoParams = z.object({ id: UuidSchema });
const VisitaParams = z.object({ id: UuidSchema, visitaId: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  // Idempotente: el cliente genera el UUID, así que reenviar desde la cola offline no duplica.
  app.put('/campos/:id/visitas/:visitaId', async (req, reply) => {
    const user = requireUser(req);
    const { id, visitaId } = VisitaParams.parse(req.params);
    const input = VisitaInput.parse(req.body);
    const now = app.clock.now();
    const role = await authorize(app.db, user.id, id, 'visita.create', now);
    const { visita, created } = await upsertVisita(app.db, app.storage, {
      userId: user.id,
      role,
      campoId: id,
      visitaId,
      input,
      now,
    });
    if (created) app.track(user.id, id, 'visita_creada');
    return reply.status(created ? 201 : 200).send(visita);
  });

  // Responsable y editores ven todas; el resto (muestreador) solo las propias.
  app.get('/campos/:id/visitas', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = VisitasQuery.parse(req.query);
    const now = app.clock.now();
    const role = await authorize(app.db, user.id, id, 'visita.create', now);
    return listVisitasCampo(app.db, app.storage, {
      campoId: id,
      userId: user.id,
      role,
      canReadAll: MATRIX[role].includes('visita.read_all'),
      q,
      now,
    });
  });

  app.get('/me/visitas', async (req) => {
    const user = requireUser(req);
    const q = VisitasQuery.pick({ cursor: true, limit: true }).parse(req.query);
    return listMisVisitas(app.db, app.storage, { userId: user.id, q, now: app.clock.now() });
  });

  app.delete('/campos/:id/visitas/:visitaId', async (req, reply) => {
    const user = requireUser(req);
    const { id, visitaId } = VisitaParams.parse(req.params);
    const now = app.clock.now();
    const role = await authorize(app.db, user.id, id, 'visita.create', now);
    const row = await getVisitaRow(app.db, visitaId);
    if (!row || row.campoId !== id) return reply.status(204).send();
    if (!canEdit(row, user.id, role, now)) {
      throw new AppError('forbidden', 403, 'No podés borrar esta visita');
    }
    await ocultarVisita(app.db, visitaId);
    return reply.status(204).send();
  });
};

export default routes;
