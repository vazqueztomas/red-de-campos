import { UuidSchema } from '@campos/shared/ids';
import { ListReportesQuery, UpdateReporteInput } from '@campos/shared/moderation';
import {
  ExportKind,
  HideCampoInput,
  PageQuery,
  SetFlagInput,
  StatsQuery,
  SuperAdminUnlockInput,
  SuspendInput,
} from '@campos/shared/superadmin';
import { and, eq, gt } from 'drizzle-orm';
import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { sessions, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { createRateLimiter } from '../auth/rate-limit';
import {
  createSession,
  hashToken,
  SESSION_COOKIE,
  SUPERADMIN_ORIGIN_COOKIE,
  sessionCookieOptions,
  setSessionCookie,
} from '../auth/session';
import { resetDemoData } from '../demo/data';
import { demoEnabled } from '../demo/routes';
import { isDemoEmail } from '../demo/scope';
import { listReportes, updateReporte } from '../moderation/service';
import { audit, listAudit } from './audit';
import { buildExport } from './export';
import { FLAG_KEYS, type FlagKey, listFlags, setFlag } from './flags';
import {
  isListedSuperAdmin,
  notFound,
  requireSuperAdmin,
  SUPERADMIN_UNLOCK_COOKIE,
  safeEqual,
  UNLOCK_TTL_MS,
  unlockValue,
} from './gate';
import { systemHealth } from './health';
import {
  getUserBasic,
  getUserDetail,
  listCampos,
  listUsers,
  revealCampoPhone,
  revealUserPhone,
  setCampoModerationHidden,
  suspendUser,
  unsuspendUser,
} from './service';
import { defaultRange, superAdminStats } from './stats';

/** "Ver como" dura poco: 1 hora. */
export const IMPERSONATION_TTL_MS = 3600_000;

const IdParams = z.object({ id: UuidSchema });
const id = (req: FastifyRequest) => IdParams.parse(req.params).id;

/** Sesión real guardada en la cookie de origen mientras se "ve como": debe ser de un super admin. */
async function originOperator(app: FastifyInstance, req: FastifyRequest) {
  const token = req.cookies?.[SUPERADMIN_ORIGIN_COOKIE];
  if (!token || !req.impersonatedBy) return null;
  const [row] = await app.db
    .select({
      id: users.id,
      email: users.email,
      emailVerifiedAt: users.emailVerifiedAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, app.clock.now())));
  if (!row || row.id !== req.impersonatedBy || !isListedSuperAdmin(app.config, row)) return null;
  return { ...row, token };
}

const routes: FastifyPluginAsync = async (app) => {
  const unlockLimit = createRateLimiter(app, {
    name: 'superadmin_unlock',
    max: 5,
    windowMs: 3600_000,
  });

  // POST /v1/superadmin/unlock { key }: la cuenta de la lista ingresa la clave (vale 30 días).
  app.post('/superadmin/unlock', async (req, reply) => {
    const u = req.user;
    const key = app.config.SUPERADMIN_ACCESS_KEY;
    if (!u || req.impersonatedBy || !isListedSuperAdmin(app.config, u) || !key) throw notFound();
    await unlockLimit.hit(u.id);
    const { key: given } = SuperAdminUnlockInput.parse(req.body);
    if (!safeEqual(given, key)) {
      await audit(app, req, u.id, { action: 'clave_incorrecta' });
      throw new AppError('invalid_key', 403, 'Clave incorrecta');
    }
    reply.setCookie(
      SUPERADMIN_UNLOCK_COOKIE,
      unlockValue(key, u.id),
      sessionCookieOptions(app.config, new Date(app.clock.now().getTime() + UNLOCK_TTL_MS)),
    );
    await audit(app, req, u.id, { action: 'desbloquear' });
    return { email: u.email };
  });

  // GET /v1/superadmin/session: 404 fuera de la lista, 403 superadmin_locked sin la clave.
  app.get('/superadmin/session', async (req) => {
    const u = requireSuperAdmin(req);
    return { email: u.email, nombre: u.nombre };
  });

  // GET /v1/superadmin/stats?periodo=dia|semana|mes&desde&hasta
  app.get('/superadmin/stats', async (req) => {
    requireSuperAdmin(req);
    const q = StatsQuery.parse(req.query);
    const now = app.clock.now();
    const { desde, hasta } = defaultRange(q.periodo, now, q.desde, q.hasta);
    return superAdminStats(app.db, q.periodo, desde, hasta, now);
  });

  // --- Usuarios ---
  app.get('/superadmin/users', async (req) => {
    requireSuperAdmin(req);
    return listUsers(app.db, PageQuery.parse(req.query));
  });

  app.get('/superadmin/users/:id', async (req) => {
    const admin = requireSuperAdmin(req);
    const userId = id(req);
    const detail = await getUserDetail(app.db, userId, app.clock.now());
    await audit(app, req, admin.id, {
      action: 'ver_usuario',
      targetType: 'user',
      targetId: userId,
    });
    return detail;
  });

  app.post('/superadmin/users/:id/reveal-phone', async (req) => {
    const admin = requireSuperAdmin(req);
    const userId = id(req);
    const res = await revealUserPhone(app.db, userId);
    await audit(app, req, admin.id, {
      action: 'revelar_telefono',
      targetType: 'user',
      targetId: userId,
    });
    return res;
  });

  app.post('/superadmin/users/:id/suspend', async (req) => {
    const admin = requireSuperAdmin(req);
    const userId = id(req);
    const { motivo } = SuspendInput.parse(req.body);
    const target = await getUserBasic(app.db, userId);
    if (
      target.id === admin.id ||
      isListedSuperAdmin(app.config, { ...target, emailVerifiedAt: null })
    ) {
      throw new AppError('cannot_suspend', 400, 'No se puede suspender a un super admin');
    }
    await suspendUser(app.db, userId, motivo, app.clock.now());
    await audit(app, req, admin.id, {
      action: 'suspender',
      targetType: 'user',
      targetId: userId,
      details: { motivo },
    });
    return { ok: true };
  });

  app.post('/superadmin/users/:id/unsuspend', async (req) => {
    const admin = requireSuperAdmin(req);
    const userId = id(req);
    await getUserBasic(app.db, userId);
    await unsuspendUser(app.db, userId, app.clock.now());
    await audit(app, req, admin.id, { action: 'reactivar', targetType: 'user', targetId: userId });
    return { ok: true };
  });

  // POST /v1/superadmin/users/:id/impersonate: "ver como" (solo lectura, 1 hora).
  app.post('/superadmin/users/:id/impersonate', async (req, reply) => {
    const admin = requireSuperAdmin(req);
    const userId = id(req);
    const target = await getUserBasic(app.db, userId);
    if (target.id === admin.id) throw new AppError('invalid_target', 400, 'Ya sos vos');
    if (target.suspendedAt) {
      throw new AppError('invalid_target', 400, 'La cuenta está suspendida');
    }
    if (isDemoEmail(target.email)) {
      throw new AppError('invalid_target', 400, 'Para las cuentas demo usá /demo');
    }
    const realToken = req.cookies?.[SESSION_COOKIE];
    if (!realToken) throw notFound();
    const [real] = await app.db
      .select({ expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(eq(sessions.id, hashToken(realToken)));
    if (!real) throw notFound();

    const now = app.clock.now();
    const session = await createSession(app.db, target.id, {
      now,
      userAgent: req.headers['user-agent'] ?? null,
    });
    const expiresAt = new Date(now.getTime() + IMPERSONATION_TTL_MS);
    await app.db
      .update(sessions)
      .set({ expiresAt, impersonatedBy: admin.id })
      .where(eq(sessions.id, hashToken(session.token)));
    reply.setCookie(
      SUPERADMIN_ORIGIN_COOKIE,
      realToken,
      sessionCookieOptions(app.config, real.expiresAt),
    );
    setSessionCookie(reply, app.config, session.token, expiresAt);
    await audit(app, req, admin.id, { action: 'ver_como', targetType: 'user', targetId: userId });
    return { ok: true, expiresAt: expiresAt.toISOString() };
  });

  // POST /v1/superadmin/impersonate/exit: vuelve a la sesión real del super admin.
  app.post('/superadmin/impersonate/exit', async (req, reply) => {
    const op = await originOperator(app, req);
    if (!op) throw notFound();
    const viewed = req.user?.id ?? null;
    if (req.sessionId) await app.db.delete(sessions).where(eq(sessions.id, req.sessionId));
    setSessionCookie(reply, app.config, op.token, op.expiresAt);
    reply.clearCookie(SUPERADMIN_ORIGIN_COOKIE, sessionCookieOptions(app.config));
    await audit(app, req, op.id, { action: 'ver_como_fin', targetType: 'user', targetId: viewed });
    return reply.status(204).send();
  });

  // GET /v1/superadmin/impersonation: a quién se está viendo (solo dentro de "ver como").
  app.get('/superadmin/impersonation', async (req) => {
    const op = await originOperator(app, req);
    if (!op || !req.user) throw notFound();
    return { viendoComo: req.user.nombre, email: req.user.email, operador: op.email };
  });

  // --- Campos ---
  app.get('/superadmin/campos', async (req) => {
    requireSuperAdmin(req);
    return listCampos(app.db, PageQuery.parse(req.query));
  });

  app.post('/superadmin/campos/:id/reveal-phone', async (req) => {
    const admin = requireSuperAdmin(req);
    const campoId = id(req);
    const res = await revealCampoPhone(app.db, campoId);
    await audit(app, req, admin.id, {
      action: 'revelar_telefono',
      targetType: 'campo',
      targetId: campoId,
    });
    return res;
  });

  app.post('/superadmin/campos/:id/hide', async (req) => {
    const admin = requireSuperAdmin(req);
    const campoId = id(req);
    const { motivo } = HideCampoInput.parse(req.body);
    const c = await setCampoModerationHidden(app.db, campoId, true, app.clock.now());
    await audit(app, req, admin.id, {
      action: 'ocultar_campo',
      targetType: 'campo',
      targetId: campoId,
      details: { motivo, nombre: c.name },
    });
    return { ok: true };
  });

  app.post('/superadmin/campos/:id/unhide', async (req) => {
    const admin = requireSuperAdmin(req);
    const campoId = id(req);
    const c = await setCampoModerationHidden(app.db, campoId, false, app.clock.now());
    await audit(app, req, admin.id, {
      action: 'mostrar_campo',
      targetType: 'campo',
      targetId: campoId,
      details: { nombre: c.name },
    });
    return { ok: true };
  });

  // --- Moderación (los mismos reportes que /admin/reportes, con auditoría) ---
  app.get('/superadmin/reportes', async (req) => {
    requireSuperAdmin(req);
    const { status } = ListReportesQuery.parse(req.query);
    return { items: await listReportes(app.db, status) };
  });

  app.patch('/superadmin/reportes/:id', async (req) => {
    const admin = requireSuperAdmin(req);
    const repId = id(req);
    const input = UpdateReporteInput.parse(req.body);
    const row = await updateReporte(app.db, admin.id, repId, input, app.clock.now());
    await audit(app, req, admin.id, {
      action: 'resolver_reporte',
      targetType: 'reporte',
      targetId: repId,
      details: { status: input.status, accion: input.accion?.tipo ?? null },
    });
    return row;
  });

  // --- Auditoría ---
  app.get('/superadmin/audit', async (req) => {
    requireSuperAdmin(req);
    const { page } = PageQuery.parse(req.query);
    const pageSize = 100;
    const res = await listAudit(app.db, { limit: pageSize, offset: (page - 1) * pageSize });
    return { ...res, page, pageSize };
  });

  // --- Flags, demo y sistema ---
  app.get('/superadmin/flags', async (req) => {
    requireSuperAdmin(req);
    return { items: await listFlags(app.db) };
  });

  app.put('/superadmin/flags/:key', async (req) => {
    const admin = requireSuperAdmin(req);
    const key = z
      .enum(FLAG_KEYS as [FlagKey, ...FlagKey[]])
      .parse((req.params as { key: string }).key);
    const { enabled } = SetFlagInput.parse(req.body);
    await setFlag(app.db, key, enabled, admin.id, app.clock.now());
    await audit(app, req, admin.id, {
      action: 'cambiar_flag',
      targetType: 'flag',
      targetId: key,
      details: { enabled },
    });
    return { items: await listFlags(app.db) };
  });

  app.post('/superadmin/demo/reset', async (req) => {
    const admin = requireSuperAdmin(req);
    if (!demoEnabled(app.config)) {
      throw new AppError('demo_off', 409, 'El modo demo está apagado (DEMO_MODE)');
    }
    await resetDemoData(app.db, { now: app.clock.now(), termsVersion: app.config.TERMS_VERSION });
    await audit(app, req, admin.id, { action: 'reiniciar_demo', targetType: 'demo' });
    return { ok: true };
  });

  app.get('/superadmin/health', async (req) => {
    requireSuperAdmin(req);
    return systemHealth(app);
  });

  // GET /v1/superadmin/export/:kind → CSV
  app.get('/superadmin/export/:kind', async (req, reply) => {
    const admin = requireSuperAdmin(req);
    const kind = ExportKind.parse((req.params as { kind: string }).kind.replace(/\.csv$/, ''));
    const now = app.clock.now();
    const csv = await buildExport(app.db, kind, now);
    await audit(app, req, admin.id, { action: 'exportar', targetType: 'export', targetId: kind });
    const fecha = now.toISOString().slice(0, 10);
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="tranquera-${kind}-${fecha}.csv"`)
      .header('Cache-Control', 'no-store')
      .send(csv);
  });
};

export default routes;
