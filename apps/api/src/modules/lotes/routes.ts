import { campanaDe } from '@campos/shared/campana';
import { UuidSchema } from '@campos/shared/ids';
import {
  CreateCultivoInput,
  CreateLoteInput,
  UpdateCultivoInput,
  UpdateLoteInput,
} from '@campos/shared/lotes';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getCampaignStartMonth } from '../lluvias/acumulados';
import { listAnalisis, serializeAnalisis } from '../suelo/service';
import { listLotes } from './queries';
import {
  createCultivo,
  createLote,
  deleteCultivo,
  deleteLote,
  getLoteOr404,
  listCultivos,
  updateCultivo,
  updateLote,
} from './service';

const IdParams = z.object({ id: UuidSchema });
const CultivoParams = z.object({ id: UuidSchema, cultivoId: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  // Carga el lote y autoriza contra su campo: 404 si el lote no existe, 403/404 según authorize.
  async function lote(
    req: Parameters<typeof requireUser>[0],
    loteId: string,
    action: 'campo.read_full' | 'campo.write_data',
  ) {
    const user = requireUser(req);
    const row = await getLoteOr404(app.db, loteId);
    await authorize(app.db, user.id, row.campoId, action, app.clock.now());
    return row;
  }

  app.get('/campos/:id/lotes', async (req) => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    return { lotes: await listLotes(app.db, id) };
  });

  app.post('/campos/:id/lotes', async (req, reply) => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const input = CreateLoteInput.parse(req.body);
    return reply.status(201).send(await createLote(app.db, id, input));
  });

  app.get('/lotes/:id', async (req) => {
    const { id } = IdParams.parse(req.params);
    return lote(req, id, 'campo.read_full');
  });

  /** Ficha del lote: datos, todos sus cultivos (rotación) y sus análisis de suelo. */
  app.get('/lotes/:id/ficha', async (req) => {
    const { id } = IdParams.parse(req.params);
    const row = await lote(req, id, 'campo.read_full');
    const startMonth = await getCampaignStartMonth(app.db, row.campoId);
    const [cultivos, analisis] = await Promise.all([
      listCultivos(app.db, id),
      listAnalisis(app.db, row.campoId, { loteId: id }),
    ]);
    return {
      lote: row,
      campanaActual: campanaDe(app.clock.now(), startMonth),
      cultivos,
      analisis: await Promise.all(analisis.map((a) => serializeAnalisis(app.storage, a))),
    };
  });

  app.patch('/lotes/:id', async (req) => {
    const { id } = IdParams.parse(req.params);
    await lote(req, id, 'campo.write_data');
    return updateLote(app.db, id, UpdateLoteInput.parse(req.body));
  });

  app.delete('/lotes/:id', async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    const row = await lote(req, id, 'campo.write_data');
    await deleteLote(app.db, row);
    return reply.status(204).send();
  });

  app.get('/lotes/:id/cultivos', async (req) => {
    const { id } = IdParams.parse(req.params);
    await lote(req, id, 'campo.read_full');
    return { cultivos: await listCultivos(app.db, id) };
  });

  app.post('/lotes/:id/cultivos', async (req, reply) => {
    const { id } = IdParams.parse(req.params);
    await lote(req, id, 'campo.write_data');
    return reply
      .status(201)
      .send(await createCultivo(app.db, id, CreateCultivoInput.parse(req.body)));
  });

  app.patch('/lotes/:id/cultivos/:cultivoId', async (req) => {
    const { id, cultivoId } = CultivoParams.parse(req.params);
    await lote(req, id, 'campo.write_data');
    return updateCultivo(app.db, id, cultivoId, UpdateCultivoInput.parse(req.body));
  });

  app.delete('/lotes/:id/cultivos/:cultivoId', async (req, reply) => {
    const { id, cultivoId } = CultivoParams.parse(req.params);
    await lote(req, id, 'campo.write_data');
    await deleteCultivo(app.db, id, cultivoId);
    return reply.status(204).send();
  });
};

export default routes;
