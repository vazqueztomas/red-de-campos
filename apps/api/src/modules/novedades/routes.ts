import { UuidSchema } from '@campos/shared/ids';
import { NovedadesQuery, NovedadInput, NovedadPatch } from '@campos/shared/novedades';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import {
  createNovedad,
  deleteNovedad,
  getNovedadRow,
  listNovedades,
  updateNovedad,
} from './service';

const CampoParams = z.object({ id: UuidSchema });
const NovedadParams = z.object({ id: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  app.get('/campos/:id/novedades', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = NovedadesQuery.parse(req.query);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    return listNovedades(app.db, app.storage, id, q);
  });

  app.post('/campos/:id/novedades', async (req, reply) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const input = NovedadInput.parse(req.body);
    await authorize(app.db, user.id, id, 'novedad.create', app.clock.now());
    const nov = await createNovedad(app.db, app.storage, user.id, id, input);
    return reply.status(201).send(nov);
  });

  /** Solo el autor o el responsable del campo (con acceso vigente) editan o borran. */
  async function loadEditable(userId: string, novedadId: string) {
    const row = await getNovedadRow(app.db, novedadId);
    const role = await authorize(app.db, userId, row.campoId, 'novedad.create', app.clock.now());
    if (row.authorId !== userId && role !== 'responsable') {
      throw new AppError('forbidden', 403, 'Solo el autor o el responsable pueden modificarla');
    }
    return row;
  }

  app.patch('/novedades/:id', async (req) => {
    const user = requireUser(req);
    const { id } = NovedadParams.parse(req.params);
    const patch = NovedadPatch.parse(req.body);
    const row = await loadEditable(user.id, id);
    return updateNovedad(app.db, app.storage, row, patch);
  });

  app.delete('/novedades/:id', async (req, reply) => {
    const user = requireUser(req);
    const { id } = NovedadParams.parse(req.params);
    const row = await loadEditable(user.id, id);
    await deleteNovedad(app.db, app.storage, row);
    return reply.status(204).send();
  });
};

export default routes;
