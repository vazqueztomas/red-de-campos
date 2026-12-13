import { CreateCampoInput } from '@campos/shared/campos';
import type { FastifyPluginAsync } from 'fastify';
import { requireUser } from '../auth/session';
import { toFullCampo } from './serializers';
import { createCampo } from './service';

const routes: FastifyPluginAsync = async (app) => {
  // POST /v1/campos
  app.post('/campos', async (req, reply) => {
    const user = requireUser(req);
    const input = CreateCampoInput.parse(req.body);
    const campo = await createCampo(app.db, user, input);
    return reply.status(201).send(toFullCampo(campo));
  });
};

export default routes;
