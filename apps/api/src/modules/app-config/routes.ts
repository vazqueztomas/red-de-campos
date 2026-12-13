import type { FastifyPluginAsync } from 'fastify';
import { emailEnabled } from '../mailer';

/** `GET /v1/config`: qué funciones están activas, para que la web oculte lo que no hay (público). */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/config', async () => ({ emailEnabled: emailEnabled(app.config) }));
};

export default routes;
