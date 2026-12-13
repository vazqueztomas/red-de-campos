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
import { clearSessionCookie, requireUser, setSessionCookie } from './session';

const routes: FastifyPluginAsync = async (app) => {
  const registerLimit = createRateLimiter(app.clock, { max: 5, windowMs: 3600_000 });

  // En producción el límite es fijo (10 por minuto); fuera de ella se puede subir por env para e2e.
  const loginMax =
    app.config.NODE_ENV === 'production' ? 10 : (app.config.AUTH_LOGIN_MAX_PER_MINUTE ?? 10);
  const loginLimit = createRateLimiter(app.clock, { max: loginMax, windowMs: 60_000 });

  const emailLimit = createRateLimiter(app.clock, { max: 5, windowMs: 3600_000 });
  const tokenLimit = createRateLimiter(app.clock, { max: 10, windowMs: 3600_000 });

  // POST /v1/auth/register
  app.post('/auth/register', async (req, reply) => {
    registerLimit.hit(req.ip);
    const input = RegisterInput.parse(req.body);
    const { user, session } = await registerUser(app, input, {
      userAgent: req.headers['user-agent'] ?? null,
    });
    setSessionCookie(reply, app.config, session.token, session.expiresAt);
    return reply.status(201).send({ user: await toMe(app, user) });
  });
  // POST /v1/auth/login
  app.post('/auth/login', async (req, reply) => {
    loginLimit.hit(req.ip);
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
    clearSessionCookie(reply, app.config);
    return reply.status(204).send();
  });

  // GET /v1/me
  app.get('/me', async (req) => ({ user: await toMe(app, requireUser(req)) }));

  // PATCH /v1/me
  app.patch('/me', async (req) => {
    const user = requireUser(req);
    const input = UpdateMeInput.parse(req.body);
    return { user: await toMe(app, await updateMe(app, user.id, input)) };
  });
  // POST /v1/auth/verify-email { token }
  app.post('/auth/verify-email', async (req) => {
    tokenLimit.hit(req.ip);
    await verifyEmail(app, TokenInput.parse(req.body).token);
    return { ok: true };
  });

  // POST /v1/auth/resend-verification (con sesión)
  app.post('/auth/resend-verification', async (req) => {
    const user = requireUser(req);
    emailLimit.hit(`resend:${user.id}`);
    await resendVerification(app, user.id);
    return { ok: true };
  });

  // POST /v1/auth/forgot-password { email }: 200 exista o no la cuenta
  app.post('/auth/forgot-password', async (req) => {
    emailLimit.hit(`forgot:${req.ip}`);
    await forgotPassword(app, ForgotPasswordInput.parse(req.body).email);
    return { ok: true };
  });

  // POST /v1/auth/reset-password { token, password }
  app.post('/auth/reset-password', async (req) => {
    tokenLimit.hit(req.ip);
    const { token, password } = ResetPasswordInput.parse(req.body);
    await resetPassword(app, token, password);
    return { ok: true };
  });
};

export default routes;
