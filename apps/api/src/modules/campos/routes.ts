import {
  type CampoAccess,
  CheckDuplicatesInput,
  CreateCampoInput,
  UpdateCampoInput,
} from '@campos/shared/campos';
import { UuidSchema } from '@campos/shared/ids';
import { and, asc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { accessRequests, campoMembers, campos } from '../../db/schema';
import { AppError } from '../../http/errors';
import { authorize, getActiveRole } from '../access/authorize';
import { requireUser } from '../auth/session';
import { ensureCelda, requestSync } from '../clima/service';
import { assertSameSandbox } from '../demo/scope';
import { emailEnabled } from '../mailer';
import { findDuplicates } from './duplicates';
import { fichaRoutes } from './ficha';
import { getCampoRow, selectCampos } from './queries';
import { toFullCampo, toPublicCampo } from './serializers';
import { createCampo, deleteCampo, updateCampo } from './service';

const IdParams = z.object({ id: UuidSchema });

const routes: FastifyPluginAsync = async (app) => {
  await app.register(fichaRoutes);

  // POST /v1/campos/check-duplicates
  app.post('/campos/check-duplicates', async (req) => {
    const user = requireUser(req);
    const input = CheckDuplicatesInput.parse(req.body);
    const rows = await findDuplicates(app.db, input, user);
    return { duplicates: rows.map((r) => toPublicCampo(r)) };
  });

  // POST /v1/campos
  /**
   * Historial climático automático: al crear o mover un campo se encola la sincronización de su celda
   * (sobre la ubicación pública), así la pestaña Clima ya tiene datos cuando el usuario la abre.
   */
  const prefetchClima = async (campo: { locationPublic: { coordinates: [number, number] } }) => {
    try {
      const [lng, lat] = campo.locationPublic.coordinates;
      const celda = await ensureCelda(app.db, app.clima, { lat, lng });
      await requestSync(app.jobs, celda, app.clock.now());
    } catch (err) {
      // El clima es un extra: si falla, el campo se crea igual (lo reintenta la primera consulta).
      app.log.warn({ err }, 'clima prefetch');
    }
  };

  app.post('/campos', async (req, reply) => {
    const user = requireUser(req);
    const input = CreateCampoInput.parse(req.body);
    const campo = await createCampo(app.db, user, input, Math.random, {
      requireVerifiedEmail: emailEnabled(app.config),
    });
    await prefetchClima(campo);
    return reply.status(201).send(toFullCampo(campo));
  });

  // GET /v1/campos/:id: completa con acceso vigente; si no, pública + access none|pending.
  app.get('/campos/:id', async (req) => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    const row = await getCampoRow(app.db, id);
    if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');

    const role = await getActiveRole(app.db, user.id, id, app.clock.now());
    if (role) {
      await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
      return { ...toFullCampo(row), access: role satisfies CampoAccess };
    }
    // Oculto y sin acceso: no existe (al oculto solo se entra por invitación).
    if (row.hidden) throw new AppError('not_found', 404, 'Campo no encontrado');
    // Campo demo para un usuario real (o real para uno demo): tampoco existe.
    await assertSameSandbox(app.db, user, id);

    const [pending] = await app.db
      .select({ id: accessRequests.id })
      .from(accessRequests)
      .where(
        and(
          eq(accessRequests.campoId, id),
          eq(accessRequests.userId, user.id),
          eq(accessRequests.status, 'pending'),
        ),
      );
    const access: CampoAccess = pending ? 'pending' : 'none';
    return {
      ...toPublicCampo(row),
      access,
      ...(pending ? { pendingRequestId: pending.id } : {}),
    };
  });

  // PATCH /v1/campos/:id (solo responsable)
  app.patch('/campos/:id', async (req) => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.edit', app.clock.now());
    const patch = UpdateCampoInput.parse(req.body);
    const campo = await updateCampo(app.db, id, patch);
    if (patch.location !== undefined) await prefetchClima(campo);
    return toFullCampo(campo);
  });

  // DELETE /v1/campos/:id (solo responsable, soft delete)
  app.delete('/campos/:id', async (req, reply) => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    await authorize(app.db, user.id, id, 'campo.delete', app.clock.now());
    await deleteCampo(app.db, id, app.clock.now());
    return reply.status(204).send();
  });

  // GET /v1/me/campos: mis campos con rol vigente y vencimiento.
  app.get('/me/campos', async (req) => {
    const user = requireUser(req);
    const now = app.clock.now();
    const memberships = await app.db
      .select({
        campoId: campoMembers.campoId,
        role: campoMembers.role,
        expiresAt: campoMembers.expiresAt,
      })
      .from(campoMembers)
      .where(
        and(
          eq(campoMembers.userId, user.id),
          or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
        ),
      );
    if (memberships.length === 0) return { items: [] };
    const rows = await selectCampos(app.db)
      .where(
        and(
          isNull(campos.deletedAt),
          inArray(
            campos.id,
            memberships.map((m) => m.campoId),
          ),
        ),
      )
      .orderBy(asc(campos.name), asc(campos.id));
    const byId = new Map(memberships.map((m) => [m.campoId, m]));
    return {
      items: rows.map((r) => {
        const m = byId.get(r.id)!;
        return { ...toFullCampo(r), role: m.role, expiresAt: m.expiresAt?.toISOString() ?? null };
      }),
    };
  });
};

export default routes;
