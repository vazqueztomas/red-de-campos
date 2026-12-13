import { SearchQuery } from '@campos/shared/search';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../http/errors';
import { requireUser } from '../auth/session';
import { searchCampos } from './service';

export const SEARCH_LIMIT_PER_MIN = 60;
const WINDOW_MS = 60_000;

const routes: FastifyPluginAsync = async (app) => {
  // Ventana deslizante en memoria por usuario (instancia única en el MVP), con el reloj inyectado.
  const hits = new Map<string, number[]>();

  function checkRateLimit(userId: string) {
    const now = app.clock.now().getTime();
    const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= SEARCH_LIMIT_PER_MIN) {
      hits.set(userId, recent);
      throw new AppError('rate_limited', 429, 'Demasiadas búsquedas, probá en un minuto');
    }
    recent.push(now);
    hits.set(userId, recent);
    if (hits.size > 5000) {
      for (const [id, ts] of hits) if (ts.every((t) => now - t >= WINDOW_MS)) hits.delete(id);
    }
  }

  // GET /v1/search/campos
  app.get('/search/campos', async (req) => {
    const user = requireUser(req);
    checkRateLimit(user.id);
    const input = SearchQuery.parse(req.query);
    const result = await searchCampos(app.db, input);
    app.track(user.id, null, 'busqueda');
    return result;
  });
};

export default routes;
