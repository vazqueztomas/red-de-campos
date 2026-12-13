import {
  CreateAccessRequestInput,
  DecideAccessRequestInput,
  DecideByTokenInput,
  ListAccessRequestsQuery,
  PreviewByTokenInput,
} from '@campos/shared/access-requests';
import { UuidSchema } from '@campos/shared/ids';
import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { AppError } from '../../http/errors';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { assertSameSandbox } from '../demo/scope';
import {
  cancelRequest,
  createRequest,
  decideByToken,
  decideRequest,
  getRequestCampoId,
  listRequests,
  previewByToken,
} from './service';

const ctxOf = (app: FastifyInstance) => ({
  db: app.db,
  jobs: app.jobs,
  track: app.track,
  now: app.clock.now(),
});

const uuidParam = (v: unknown) => {
  const r = UuidSchema.safeParse(v);
  if (!r.success) throw new AppError('not_found', 404, 'Recurso no encontrado');
  return r.data;
};

const routes: FastifyPluginAsync = async (app) => {
  // POST /v1/campos/:id/access-requests
  app.post('/campos/:id/access-requests', async (req, reply) => {
    const user = requireUser(req);
    const campoId = uuidParam((req.params as { id: string }).id);
    const input = CreateAccessRequestInput.parse(req.body ?? {});
    await assertSameSandbox(app.db, user, campoId);
    const created = await createRequest(ctxOf(app), user.id, campoId, input.message);
    return reply.status(201).send(created);
  });

  // GET /v1/campos/:id/access-requests?status=pending (solo responsable)
  app.get('/campos/:id/access-requests', async (req) => {
    const user = requireUser(req);
    const campoId = uuidParam((req.params as { id: string }).id);
    await authorize(app.db, user.id, campoId, 'campo.manage_access', app.clock.now());
    const { status } = ListAccessRequestsQuery.parse(req.query);
    return { items: await listRequests(app.db, campoId, status) };
  });

  // POST /v1/access-requests/:id/decision
  app.post('/access-requests/:id/decision', async (req) => {
    const user = requireUser(req);
    const id = uuidParam((req.params as { id: string }).id);
    const input = DecideAccessRequestInput.parse(req.body);
    const campoId = await getRequestCampoId(app.db, id);
    if (!campoId) throw new AppError('not_found', 404, 'Solicitud no encontrada');
    await authorize(app.db, user.id, campoId, 'campo.manage_access', app.clock.now());
    return decideRequest(ctxOf(app), user.id, id, input);
  });

  // DELETE /v1/access-requests/:id (cancela el solicitante)
  app.delete('/access-requests/:id', async (req) => {
    const user = requireUser(req);
    const id = uuidParam((req.params as { id: string }).id);
    return cancelRequest(app.db, user.id, id);
  });

  // POST /v1/access-requests/preview-by-token (sin sesión; no consume el token)
  app.post('/access-requests/preview-by-token', async (req) => {
    const { token } = PreviewByTokenInput.parse(req.body);
    return previewByToken(ctxOf(app), token);
  });

  // POST /v1/access-requests/decide-by-token (sin sesión; un solo uso)
  app.post('/access-requests/decide-by-token', async (req) => {
    const input = DecideByTokenInput.parse(req.body);
    return decideByToken(ctxOf(app), input);
  });
};

export default routes;
