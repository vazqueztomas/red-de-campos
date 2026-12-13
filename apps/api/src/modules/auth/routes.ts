import { LoginInput, RegisterInput, UpdateMeInput } from '@campos/shared/auth';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { sessions } from '../../db/schema';
import { createRateLimiter } from './rate-limit';
import { loginUser, registerUser, toMe, updateMe } from './service';
import { clearSessionCookie, requireUser, setSessionCookie } from './session';

const routes: FastifyPluginAsync = async (app) => {
  const registerLimit = createRateLimiter(app.clock, { max: 5, windowMs: 3600_000 });

  const loginLimit = createRateLimiter(app.clock, { max: 10, windowMs: 60_000 });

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
};

export default routes;
