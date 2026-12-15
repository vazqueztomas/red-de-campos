import { UuidSchema } from '@campos/shared/ids';
import {
  InvitarProfesionalInput,
  ModerarProfesionalInput,
  PerfilProfesionalInput,
  ProfesionalesQuery,
} from '@campos/shared/profesionales';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { perfilesProfesionales, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { authorize } from '../access/authorize';
import { createRateLimiter } from '../auth/rate-limit';
import { requireUser } from '../auth/session';
import { isDemoCampo, isDemoEmail } from '../demo/scope';
import { inviteMember } from '../members/service';
import { audit } from '../superadmin/audit';
import { requireSuperAdmin } from '../superadmin/gate';
import { getPerfilPropio, getProfesional, listProfesionales, savePerfilPropio } from './service';

const UserParams = z.object({ userId: UuidSchema });
const DAY_MS = 86_400_000;

/**
 * Directorio de profesionales: perfil opcional (nace oculto), visible solo con sesión iniciada.
 * Nunca expone teléfono, email ni datos de campos ajenos (solo conteos y partidos).
 */
const routes: FastifyPluginAsync = async (app) => {
  const inviteLimit = createRateLimiter(app, {
    name: 'profesional_invitar',
    max: 30,
    windowMs: 3600_000,
  });

  app.get('/me/perfil-profesional', async (req) => {
    const user = requireUser(req);
    return getPerfilPropio(app.db, user.id);
  });

  app.put('/me/perfil-profesional', async (req) => {
    const user = requireUser(req);
    const input = PerfilProfesionalInput.parse(req.body);
    return savePerfilPropio(app.db, user.id, input, app.clock.now());
  });

  app.get('/profesionales', async (req) => {
    const user = requireUser(req);
    const q = ProfesionalesQuery.parse(req.query);
    return listProfesionales(app.db, user, q);
  });

  app.get('/profesionales/:userId', async (req) => {
    const user = requireUser(req);
    const { userId } = UserParams.parse(req.params);
    return getProfesional(app.db, user, userId);
  });

  // "Invitar a mi campo": el responsable da acceso a un profesional del directorio.
  app.post('/profesionales/:userId/invitar', async (req, reply) => {
    const user = requireUser(req);
    const { userId } = UserParams.parse(req.params);
    const input = InvitarProfesionalInput.parse(req.body);
    const now = app.clock.now();
    await inviteLimit.hit(user.id);
    await authorize(app.db, user.id, input.campoId, 'campo.manage_access', now);
    // Solo vale para perfiles que el directorio le muestra a esta persona.
    await getProfesional(app.db, user, userId);
    const [target] = await app.db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId));
    if (!target) throw new AppError('not_found', 404, 'Profesional no encontrado');
    if ((await isDemoCampo(app.db, input.campoId)) !== isDemoEmail(target.email)) {
      throw new AppError('demo_sandbox', 400, 'No se puede invitar a esa cuenta');
    }
    const expiresAt = input.accessDays ? new Date(now.getTime() + input.accessDays * DAY_MS) : null;
    const result = await inviteMember(
      app.db,
      app.jobs,
      input.campoId,
      user,
      { email: target.email, role: input.role, expiresAt },
      now,
      app.track,
    );
    if (result.status === 'invited') {
      // No puede pasar (el perfil es de una cuenta existente); se corta por las dudas.
      throw new AppError('conflict', 409, 'La persona no tiene cuenta');
    }
    return reply.status(201).send({ status: result.status });
  });

  // Moderación: el super admin oculta o vuelve a mostrar un perfil.
  app.patch('/superadmin/profesionales/:userId', async (req) => {
    const admin = requireSuperAdmin(req);
    const { userId } = UserParams.parse(req.params);
    const { oculto } = ModerarProfesionalInput.parse(req.body);
    const now = app.clock.now();
    const [row] = await app.db
      .update(perfilesProfesionales)
      .set({ moderatedHiddenAt: oculto ? now : null })
      .where(eq(perfilesProfesionales.userId, userId))
      .returning({ userId: perfilesProfesionales.userId });
    if (!row) throw new AppError('not_found', 404, 'Perfil no encontrado');
    await audit(app, req, admin.id, {
      action: oculto ? 'perfil_profesional_ocultado' : 'perfil_profesional_mostrado',
      targetType: 'user',
      targetId: userId,
    });
    return { userId, oculto };
  });
};

export default routes;
