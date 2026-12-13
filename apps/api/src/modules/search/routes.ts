import { SearchQuery } from '@campos/shared/search';
import type { FastifyPluginAsync } from 'fastify';
import { createRateLimiter } from '../auth/rate-limit';
import { requireUser } from '../auth/session';
import { searchCampos } from './service';

export const SEARCH_LIMIT_PER_MIN = 60;
const WINDOW_MS = 60_000;

const routes: FastifyPluginAsync = async (app) => {
  // Ventana fija de 60 s por usuario, guardada en la DB (compartida entre instancias).
  const searchLimit = createRateLimiter(app, {
    name: 'search',
    max: SEARCH_LIMIT_PER_MIN,
    windowMs: WINDOW_MS,
    message: 'Demasiadas búsquedas, probá en un minuto',
  });

  // GET /v1/search/campos
  app.get('/search/campos', async (req) => {
    const user = requireUser(req);
    await searchLimit.hit(user.id);
    const input = SearchQuery.parse(req.query);
    const result = await searchCampos(app.db, input, user);
    if (!req.impersonatedBy) app.track(user.id, null, 'busqueda');
    return result;
  });
};

export default routes;
