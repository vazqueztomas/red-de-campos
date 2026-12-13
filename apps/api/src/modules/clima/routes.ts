import { ClimaQuery, ClimaResumenQuery } from '@campos/shared/clima';
import { UuidSchema } from '@campos/shared/ids';
import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { authorize, getActiveRole } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getCampoRow } from '../campos/queries';
import { assertSameSandbox } from '../demo/scope';
import { type ClimaContext, getClima, getResumen } from './service';

const CampoParams = z.object({ id: UuidSchema });

/**
 * El clima es regional (celdas de unos 50 km calculadas sobre la ubicación PÚBLICA): lo ve cualquiera
 * que pueda ver el campo. Lo cargado en los pluviómetros se suma solo con `campo.read_full`.
 */
async function contextFor(app: FastifyInstance, req: FastifyRequest): Promise<ClimaContext> {
  const user = requireUser(req);
  const { id } = CampoParams.parse(req.params);
  const now = app.clock.now();
  const row = await getCampoRow(app.db, id);
  if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
  const role = await getActiveRole(app.db, user.id, id, now);
  if (role) await authorize(app.db, user.id, id, 'campo.read_full', now);
  else {
    if (row.hidden) throw new AppError('not_found', 404, 'Campo no encontrado');
    await assertSameSandbox(app.db, user, id);
  }
  const [lng, lat] = row.locationPublic.coordinates;
  return {
    db: app.db,
    provider: app.clima,
    jobs: app.jobs,
    now,
    campoId: id,
    locationPublic: { lat, lng },
    incluyePluviometros: Boolean(role),
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.get('/campos/:id/clima', async (req) => {
    const ctx = await contextFor(app, req);
    return getClima(ctx, ClimaQuery.parse(req.query));
  });

  app.get('/campos/:id/clima/resumen', async (req) => {
    const ctx = await contextFor(app, req);
    return getResumen(ctx, ClimaResumenQuery.parse(req.query).fecha);
  });
};

export default routes;
