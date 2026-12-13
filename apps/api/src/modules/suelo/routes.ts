import { UuidSchema } from '@campos/shared/ids';
import { AnalisisInput, AnalisisQuery, UpdateAnalisisInput } from '@campos/shared/suelo';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import {
  createAnalisis,
  deleteAnalisis,
  getAnalisisOr404,
  listAnalisis,
  serializeAnalisis,
  updateAnalisis,
} from './service';

const CampoParams = z.object({ id: UuidSchema });
const AnalisisParams = z.object({ id: UuidSchema, analisisId: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  const dropPdf = (key: string | null) => {
    // Borrado best-effort del objeto huérfano; un fallo de storage no debe romper la operación.
    if (key) app.storage.deleteObject(key).catch((err) => app.log.warn({ err }, 'delete pdf'));
  };

  app.get('/campos/:id/analisis-suelo', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const q = AnalisisQuery.parse(req.query);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    const rows = await listAnalisis(app.db, id, q);
    return { analisis: await Promise.all(rows.map((r) => serializeAnalisis(app.storage, r))) };
  });

  app.get('/campos/:id/analisis-suelo/:analisisId', async (req) => {
    const user = requireUser(req);
    const { id, analisisId } = AnalisisParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    return serializeAnalisis(app.storage, await getAnalisisOr404(app.db, id, analisisId));
  });

  app.post('/campos/:id/analisis-suelo', async (req, reply) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    const input = AnalisisInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const row = await createAnalisis(app.db, user.id, id, input);
    app.track(user.id, id, 'analisis_cargado');
    return reply.status(201).send(await serializeAnalisis(app.storage, row));
  });

  app.patch('/campos/:id/analisis-suelo/:analisisId', async (req) => {
    const user = requireUser(req);
    const { id, analisisId } = AnalisisParams.parse(req.params);
    const input = UpdateAnalisisInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const { row, oldPdfKey } = await updateAnalisis(app.db, id, analisisId, input);
    dropPdf(oldPdfKey);
    return serializeAnalisis(app.storage, row);
  });

  app.delete('/campos/:id/analisis-suelo/:analisisId', async (req, reply) => {
    const user = requireUser(req);
    const { id, analisisId } = AnalisisParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const row = await deleteAnalisis(app.db, id, analisisId);
    dropPdf(row.pdfKey);
    return reply.status(204).send();
  });
};

export default routes;
