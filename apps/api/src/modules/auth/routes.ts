import {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  TokenInput,
  UpdateMeInput,
} from '@campos/shared/auth';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { sessions } from '../../db/schema';
import { AppError } from '../../http/errors';
import { emailEnabled } from '../mailer';
import { createRateLimiter } from './rate-limit';
import {
  forgotPassword,
  loginUser,
  registerUser,
  resendVerification,
  resetPassword,
  toMe,
  updateMe,
  verifyEmail,
} from './service';
import {
  clearSessionCookie,
  DEMO_ORIGIN_COOKIE,
  hashToken,
  requireUser,
  SUPERADMIN_ORIGIN_COOKIE,
  sessionCookieOptions,
  setSessionCookie,
} from './session';

const emailDisabled = () =>
  new AppError('email_disabled', 503, 'El envío de emails no está disponible por ahora');

const routes: FastifyPluginAsync = async (app) => {
  // Límites guardados en la DB (tabla rate_limits), compartidos entre instancias.
  const registerLimit = createRateLimiter(app, { name: 'register', max: 5, windowMs: 3600_000 });
  // En producción el límite es fijo (10 por minuto); fuera de ella se puede subir por env para e2e.
  const loginMax =
    app.config.NODE_ENV === 'production' ? 10 : (app.config.AUTH_LOGIN_MAX_PER_MINUTE ?? 10);
  const loginLimit = createRateLimiter(app, { name: 'login', max: loginMax, windowMs: 60_000 });
  // emailLimit y tokenLimit los comparten dos rutas cada uno (claves distintas o mismo cupo por IP).
  const emailLimit = createRateLimiter(app, { name: 'email', max: 5, windowMs: 3600_000 });
  const tokenLimit = createRateLimiter(app, { name: 'token', max: 10, windowMs: 3600_000 });

  // POST /v1/auth/register
  app.post('/auth/register', async (req, reply) => {
    await registerLimit.hit(req.ip);
    const input = RegisterInput.parse(req.body);
    const { user, session } = await registerUser(app, input, {
      userAgent: req.headers['user-agent'] ?? null,
    });
    setSessionCookie(reply, app.config, session.token, session.expiresAt);
    return reply.status(201).send({ user: await toMe(app, user) });
  });
  // POST /v1/auth/login
  app.post('/auth/login', async (req, reply) => {
    await loginLimit.hit(req.ip);
    const input = LoginInput.parse(req.body);
    const { user, session } = await loginUser(app, input, {
      userAgent: req.headers['user-agent'] ?? null,
    });
    setSessionCookie(reply, app.config, session.token, session.expiresAt);
    return { user: await toMe(app, user) };
  });

  // POST /v1/auth/logout (idempotente: sin sesión también da 204)
  app.post('/auth/logout', async (req, reply) => {
    if (req.sessionId) await app.db.delete(sessions).where(eq(sessions.id, req.sessionId));
    // Si estaba en modo demo, también se cierra la sesión real guardada.
    const origin = req.cookies?.[DEMO_ORIGIN_COOKIE];
    if (origin) {
      await app.db.delete(sessions).where(eq(sessions.id, hashToken(origin)));
      reply.clearCookie(DEMO_ORIGIN_COOKIE, sessionCookieOptions(app.config));
    }
    // Igual con "ver como" del super admin.
    const saOrigin = req.cookies?.[SUPERADMIN_ORIGIN_COOKIE];
    if (saOrigin && req.impersonatedBy) {
      await app.db.delete(sessions).where(eq(sessions.id, hashToken(saOrigin)));
      reply.clearCookie(SUPERADMIN_ORIGIN_COOKIE, sessionCookieOptions(app.config));
    }
    clearSessionCookie(reply, app.config);
    return reply.status(204).send();
  });

  // GET /v1/me
  // `readOnly`: sesión "ver como" del super admin (la web muestra la franja y bloquea cambios).
  app.get('/me', async (req) => ({
    user: { ...(await toMe(app, requireUser(req))), readOnly: req.impersonatedBy !== null },
  }));

  // PATCH /v1/me
  app.patch('/me', async (req) => {
    const user = requireUser(req);
    const input = UpdateMeInput.parse(req.body);
    return { user: await toMe(app, await updateMe(app, user.id, input)) };
  });
  // POST /v1/auth/verify-email { token }
  app.post('/auth/verify-email', async (req) => {
    await tokenLimit.hit(req.ip);
    await verifyEmail(app, TokenInput.parse(req.body).token);
    return { ok: true };
  });

  // POST /v1/auth/resend-verification (con sesión)
  app.post('/auth/resend-verification', async (req) => {
    const user = requireUser(req);
    if (!emailEnabled(app.config)) throw emailDisabled();
    await emailLimit.hit(`resend:${user.id}`);
    await resendVerification(app, user.id);
    return { ok: true };
  });

  // POST /v1/auth/forgot-password { email }: 200 exista o no la cuenta
  app.post('/auth/forgot-password', async (req) => {
    if (!emailEnabled(app.config)) throw emailDisabled();
    await emailLimit.hit(`forgot:${req.ip}`);
    await forgotPassword(app, ForgotPasswordInput.parse(req.body).email);
    return { ok: true };
  });

  // POST /v1/auth/reset-password { token, password }
  app.post('/auth/reset-password', async (req) => {
    await tokenLimit.hit(req.ip);
    const { token, password } = ResetPasswordInput.parse(req.body);
    await resetPassword(app, token, password);
    return { ok: true };
  });
};

export default routes;
