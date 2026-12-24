import { CompararCamposQuery, CompararLotesQuery, CompararQuery } from '@campos/shared/comparar';
import { UuidSchema } from '@campos/shared/ids';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { authorize, MATRIX } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getCampoRow } from '../campos/queries';
import { getComparacionCampos } from './campos';
import { getComparacionLotes } from './lotes';
import { getComparacion } from './service';

const CampoParams = z.object({ id: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  /** Lluvias y cultivos de varias campañas lado a lado. Solo con acceso a los datos completos. */
  app.get('/campos/:id/comparar', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = CompararQuery.parse(req.query);
    const now = app.clock.now();
    const role = await authorize(app.db, user.id, id, 'campo.read_full', now);
    const row = await getCampoRow(app.db, id);
    if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
    const [lng, lat] = row.locationPublic.coordinates;
    return getComparacion(
      app.db,
      {
        db: app.db,
        provider: app.clima,
        jobs: app.jobs,
        now,
        campoId: id,
        locationPublic: { lat, lng },
        incluyePluviometros: true,
      },
      q.campanas,
      { userId: user.id, veTodasLasVisitas: MATRIX[role].includes('visita.read_all') },
    );
  });

  /** Lotes del campo lado a lado en una campaña. */
  app.get('/campos/:id/comparar/lotes', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = CompararLotesQuery.parse(req.query);
    const now = app.clock.now();
    const role = await authorize(app.db, user.id, id, 'campo.read_full', now);
    return getComparacionLotes(app.db, {
      campoId: id,
      ids: q.ids,
      campana: q.campana,
      now,
      userId: user.id,
      veTodasLasVisitas: MATRIX[role].includes('visita.read_all'),
    });
  });

  /** Varios campos míos lado a lado en una campaña. */
  app.get('/me/comparar-campos', async (req) => {
    const user = requireUser(req);
    const q = CompararCamposQuery.parse(req.query);
    const now = app.clock.now();
    return getComparacionCampos(app.db, {
      userId: user.id,
      ids: q.ids,
      campana: q.campana,
      now,
      ctxBase: { db: app.db, provider: app.clima, jobs: app.jobs, now },
    });
  });
};

export default routes;
