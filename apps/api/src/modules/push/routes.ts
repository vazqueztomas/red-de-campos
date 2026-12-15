import {
  PushPreferencesInput,
  PushSubscribeInput,
  PushUnsubscribeInput,
} from '@campos/shared/push';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../http/errors';
import { requireUser } from '../auth/session';
import { createWebPushSender } from './sender';
import { getState, setPreferences, subscribe, unsubscribe } from './service';

const routes: FastifyPluginAsync = async (app) => {
  const sender = createWebPushSender(app.config);

  // GET /v1/push → estado: ¿hay claves?, clave pública, dispositivos y grupos prendidos.
  app.get('/push', async (req) => {
    const user = requireUser(req);
    return getState(app.db, user.id, sender);
  });

  // POST /v1/push/subscribe { endpoint, keys: { p256dh, auth }, userAgent? } (idempotente)
  app.post('/push/subscribe', async (req, reply) => {
    const user = requireUser(req);
    if (!sender) throw new AppError('push_disabled', 503, 'Los avisos no están disponibles');
    const input = PushSubscribeInput.parse(req.body);
    const r = await subscribe(app.db, user.id, input);
    if (r === 'too_many') {
      throw new AppError('too_many_devices', 409, 'Ya activaste avisos en demasiados dispositivos');
    }
    return reply.status(200).send(await getState(app.db, user.id, sender));
  });

  // POST /v1/push/unsubscribe { endpoint }
  app.post('/push/unsubscribe', async (req) => {
    const user = requireUser(req);
    const { endpoint } = PushUnsubscribeInput.parse(req.body);
    await unsubscribe(app.db, user.id, endpoint);
    return getState(app.db, user.id, sender);
  });

  // PUT /v1/push/preferences { solicitudes?, accesos?, lluvia?, pronostico?, recordatorios? }
  app.put('/push/preferences', async (req) => {
    const user = requireUser(req);
    const input = PushPreferencesInput.parse(req.body);
    await setPreferences(app.db, user.id, input);
    return getState(app.db, user.id, sender);
  });
};

export default routes;
