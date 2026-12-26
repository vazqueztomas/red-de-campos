import { UuidSchema } from '@campos/shared/ids';
import { InsumoInput, MovimientoInput } from '@campos/shared/stock';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import {
  deleteInsumo,
  deleteMovimiento,
  getStock,
  upsertInsumo,
  upsertMovimiento,
} from './service';

const CampoParams = z.object({ id: UuidSchema });
const InsumoParams = z.object({ id: UuidSchema, insumoId: UuidSchema });
const MovParams = z.object({ id: UuidSchema, movId: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  // Solo con acceso completo al campo; nunca entra en la vista pública.
  app.get('/campos/:id/stock', async (req) => {
    const user = requireUser(req);
    const { id } = CampoParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    return getStock(app.db, id);
  });

  app.put('/campos/:id/stock/insumos/:insumoId', async (req, reply) => {
    const user = requireUser(req);
    const { id, insumoId } = InsumoParams.parse(req.params);
    const input = InsumoInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const { created } = await upsertInsumo(app.db, {
      userId: user.id,
      campoId: id,
      insumoId,
      input,
    });
    if (created) app.track(user.id, id, 'stock_insumo_creado');
    return reply.status(created ? 201 : 200).send({ id: insumoId });
  });

  app.delete('/campos/:id/stock/insumos/:insumoId', async (req, reply) => {
    const user = requireUser(req);
    const { id, insumoId } = InsumoParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    await deleteInsumo(app.db, id, insumoId);
    return reply.status(204).send();
  });

  app.put('/campos/:id/stock/movimientos/:movId', async (req, reply) => {
    const user = requireUser(req);
    const { id, movId } = MovParams.parse(req.params);
    const input = MovimientoInput.parse(req.body);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    const { created, saldo } = await upsertMovimiento(app.db, {
      userId: user.id,
      campoId: id,
      movId,
      input,
    });
    if (created) app.track(user.id, id, 'stock_movimiento');
    return reply.status(created ? 201 : 200).send({ id: movId, saldo });
  });

  app.delete('/campos/:id/stock/movimientos/:movId', async (req, reply) => {
    const user = requireUser(req);
    const { id, movId } = MovParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.write_data', app.clock.now());
    await deleteMovimiento(app.db, id, movId);
    return reply.status(204).send();
  });
};

export default routes;
