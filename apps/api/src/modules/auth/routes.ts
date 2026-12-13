import { RegisterInput } from '@campos/shared/auth';
import type { FastifyPluginAsync } from 'fastify';
import { createRateLimiter } from './rate-limit';
import { registerUser, toMe } from './service';
import { setSessionCookie } from './session';

const routes: FastifyPluginAsync = async (app) => {
  const registerLimit = createRateLimiter(app.clock, { max: 5, windowMs: 3600_000 });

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
};

export default routes;
