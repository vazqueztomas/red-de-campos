import { UuidSchema } from '@campos/shared/ids';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../http/errors';
import { authorize, getActiveRole } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getCampoRow } from '../campos/queries';
import { assertSameSandbox } from '../demo/scope';
import { sueloEnPunto, sueloEnZona } from './service';

const CampoParams = z.object({ id: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  /**
   * Suelo de referencia (carta del INTA). Con acceso: la unidad en la ubicación real. Sin acceso:
   * las unidades a 3 km del punto público. La consulta es local (PostGIS): no sale a ningún servicio.
   */
  app.get('/campos/:id/suelo-referencia', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const now = app.clock.now();
    const row = await getCampoRow(app.db, id);
    if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
    const role = await getActiveRole(app.db, user.id, id, now);
    if (role) {
      await authorize(app.db, user.id, id, 'campo.read_full', now);
      const [lng, lat] = row.location.coordinates;
      return sueloEnPunto(app.db, { lat, lng });
    }
    if (row.hidden) throw new AppError('not_found', 404, 'Campo no encontrado');
    await assertSameSandbox(app.db, user, id);
    const [lng, lat] = row.locationPublic.coordinates;
    return sueloEnZona(app.db, { lat, lng });
  });
};

export default routes;
