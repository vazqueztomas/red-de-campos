import { CompararQuery } from '@campos/shared/comparar';
import { UuidSchema } from '@campos/shared/ids';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getCampoRow } from '../campos/queries';
import { getComparacion } from './service';

const CampoParams = z.object({ id: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  /** Lluvias y cultivos de varias campañas lado a lado. Solo con acceso a los datos completos. */
  app.get('/campos/:id/comparar', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = CompararQuery.parse(req.query);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.read_full', now);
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
    );
  });
};

export default routes;
