import { UuidSchema } from '@campos/shared/ids';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getLoteOr404 } from '../lotes/service';
import { leerNdvi, requestNdviSync } from './service';

const IdParams = z.object({ id: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  /**
   * Índice verde (NDVI) del lote por imagen satelital. Mismo permiso que la ficha del lote (nunca
   * entra en la vista pública). Si faltan imágenes nuevas, encola la búsqueda y avisa con
   * `actualizando`: el navegador vuelve a pedir en unos segundos.
   */
  app.get('/lotes/:id/ndvi', async (req) => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    const lote = await getLoteOr404(app.db, id);
    await authorize(app.db, user.id, lote.campoId, 'campo.read_full', app.clock.now());
    const apagado = app.config.NDVI_PROVIDER === 'off';
    const actualizando = apagado
      ? false
      : await requestNdviSync(app.db, app.jobs, lote, app.clock.now());
    return leerNdvi(app.db, lote, { actualizando, apagado });
  });
};

export default routes;
