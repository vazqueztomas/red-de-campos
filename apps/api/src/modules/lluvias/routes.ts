import { UuidSchema } from '@campos/shared/ids';
import {
  AcumuladosQuery,
  DeletePluviometroQuery,
  LluviaInput,
  LluviasQuery,
  PluviometroInput,
} from '@campos/shared/lluvias';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { campanaActual, getAcumuladosCampana } from './acumulados';
import { notifyLluviaCargada } from './notify';
import {
  createPluviometro,
  deleteLluvia,
  deletePluviometro,
  listLluvias,
  listPluviometros,
  updatePluviometro,
  upsertLluvia,
} from './service';

const CampoParams = z.object({ id: UuidSchema });
const LluviaParams = z.object({ id: UuidSchema, lluviaId: UuidSchema });
const PluviometroParams = z.object({ id: UuidSchema, pluviometroId: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  app.put('/campos/:id/lluvias/:lluviaId', async (req, reply) => {
    const user = requireUser(req);
    const { id, lluviaId } = LluviaParams.parse(req.params);
    const input = LluviaInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const { lluvia, created } = await upsertLluvia(app.db, user.id, id, lluviaId, input);
    if (created) {
      app.track(user.id, id, 'lluvia_cargada');
      await notifyLluviaCargada(app.db, app.clock.now(), user.id, id, lluvia);
    }
    return reply.status(200).send(lluvia);
  });

  app.delete('/campos/:id/lluvias/:lluviaId', async (req, reply) => {
    const user = requireUser(req);
    const { id, lluviaId } = LluviaParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    await deleteLluvia(app.db, id, lluviaId);
    return reply.status(204).send();
  });

  app.get('/campos/:id/lluvias', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = LluviasQuery.parse(req.query);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    return { lluvias: await listLluvias(app.db, id, q) };
  });

  app.get('/campos/:id/lluvias/acumulados', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = AcumuladosQuery.parse(req.query);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    const campana = q.campana ?? (await campanaActual(app.db, id, app.clock.now()));
    return getAcumuladosCampana(
      app.db,
      id,
      campana,
      q.pluviometro && q.pluviometro !== 'campo' ? q.pluviometro : null,
    );
  });

  // --- Pluviómetros ---
  app.get('/campos/:id/pluviometros', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    return { pluviometros: await listPluviometros(app.db, id) };
  });

  app.post('/campos/:id/pluviometros', async (req, reply) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const input = PluviometroInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    return reply.status(201).send(await createPluviometro(app.db, id, input));
  });

  app.patch('/campos/:id/pluviometros/:pluviometroId', async (req) => {
    const user = requireUser(req);
    const { id, pluviometroId } = PluviometroParams.parse(req.params);
    const input = PluviometroInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    return updatePluviometro(app.db, id, pluviometroId, input);
  });

  app.delete('/campos/:id/pluviometros/:pluviometroId', async (req, reply) => {
    const user = requireUser(req);
    const { id, pluviometroId } = PluviometroParams.parse(req.params);
    const { moverA } = DeletePluviometroQuery.parse(req.query);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    await deletePluviometro(app.db, id, pluviometroId, moverA);
    return reply.status(204).send();
  });
};

export default routes;
