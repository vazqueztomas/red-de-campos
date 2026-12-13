import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../http/errors';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// El PUT a la URL firmada del storage local lo hace el navegador sin nuestro header.
const EXEMPT_PREFIXES = ['/v1/uploads/local/'];

/** Toda mutación exige `X-Requested-With: campos` y, si trae Origin, que esté en la allowlist. */
export default fp(async (app: FastifyInstance) => {
  app.addHook('onRequest', async (req) => {
    if (!MUTATING.has(req.method)) return;
    const path = req.url.split('?')[0] ?? '';
    if (req.method === 'PUT' && EXEMPT_PREFIXES.some((p) => path.startsWith(p))) return;

    if (req.headers['x-requested-with'] !== 'campos') {
      throw new AppError('csrf', 403, 'Falta el header X-Requested-With');
    }
    const origin = req.headers.origin;
    if (origin && !app.config.ALLOWED_ORIGINS.includes(origin)) {
      throw new AppError('csrf', 403, 'Origen no permitido');
    }
  });
});
