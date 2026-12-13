import { DemoEnterInput, type DemoPersona, type DemoStatus } from '@campos/shared/demo';
import { and, eq, gt } from 'drizzle-orm';
import type { FastifyInstance, FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../../config';
import { sessions, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import {
  createSession,
  DEMO_ORIGIN_COOKIE,
  hashToken,
  SESSION_COOKIE,
  sessionCookieOptions,
  setSessionCookie,
} from '../auth/session';
import { DEMO_PERSONAS, ensureDemoData, listDemoCampos, resetDemoData } from './data';
import { isDemoEmail } from './scope';

/** Las sesiones demo duran poco: 12 horas. */
export const DEMO_SESSION_TTL_MS = 12 * 3600 * 1000;

interface Operator {
  id: string;
  email: string;
  /** Token de la sesión real guardado en la cookie de origen (null si la sesión actual es la real). */
  originToken: string | null;
  originExpiresAt: Date | null;
}

export const demoEnabled = (config: Config) =>
  config.DEMO_MODE === 'on' && (config.DEMO_ALLOWED_EMAILS?.length ?? 0) > 0;

const isAllowed = (
  config: Config,
  u: { email: string; emailVerifiedAt: Date | null } | null | undefined,
) =>
  !!u &&
  u.emailVerifiedAt !== null &&
  !isDemoEmail(u.email) &&
  (config.DEMO_ALLOWED_EMAILS ?? []).includes(u.email.toLowerCase());

// Para cualquiera que no esté habilitado, el modo demo no existe: siempre el mismo 404.
const notFound = () => new AppError('not_found', 404, 'No encontrado');

async function sessionUser(app: FastifyInstance, token: string) {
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
  return row ?? null;
}

/**
 * Quién maneja el modo demo. Con la sesión real: el propio usuario, si está en la lista. Con una
 * sesión demo: el dueño de la sesión real guardada en la cookie de origen, si sigue vigente y en
 * la lista. Cualquier otro caso (flag apagado, sin sesión, usuario no habilitado, cookie de origen
 * ausente o inválida) es 404.
 */
async function resolveOperator(app: FastifyInstance, req: FastifyRequest): Promise<Operator> {
  if (!demoEnabled(app.config) || !req.user) throw notFound();
  if (!isDemoEmail(req.user.email)) {
    if (!isAllowed(app.config, req.user)) throw notFound();
    return { id: req.user.id, email: req.user.email, originToken: null, originExpiresAt: null };
  }
  const token = req.cookies?.[DEMO_ORIGIN_COOKIE];
  if (!token) throw notFound();
  const origin = await sessionUser(app, token);
  if (!origin || !isAllowed(app.config, origin)) throw notFound();
  return {
    id: origin.id,
    email: origin.email,
    originToken: token,
    originExpiresAt: origin.expiresAt,
  };
}

function personaOf(email: string): DemoPersona | null {
  for (const [key, p] of Object.entries(DEMO_PERSONAS)) {
    if (p.email === email.toLowerCase()) return key as DemoPersona;
  }
  return null;
}

async function status(
  app: FastifyInstance,
  op: Operator,
  active: DemoPersona | null,
): Promise<DemoStatus> {
  return {
    active,
    originEmail: op.email,
    personas: (Object.keys(DEMO_PERSONAS) as DemoPersona[]).map((key) => ({
      key,
      nombre: DEMO_PERSONAS[key].nombre,
      descripcion: DEMO_PERSONAS[key].descripcion,
    })),
    campos: await listDemoCampos(app.db),
  };
}

function audit(app: FastifyInstance, op: Operator, action: string, persona?: DemoPersona) {
  app.log.warn({ demo: true, operatorId: op.id, action, persona }, `demo.${action}`);
  void app.track(op.id, null, persona ? `demo_${action}_${persona}` : `demo_${action}`);
}

function setOriginCookie(reply: FastifyReply, config: Config, token: string, expires: Date) {
  reply.setCookie(DEMO_ORIGIN_COOKIE, token, sessionCookieOptions(config, expires));
}

const routes: FastifyPluginAsync = async (app) => {
  // GET /v1/demo: estado del modo demo (404 para quien no esté habilitado).
  app.get('/demo', async (req) => {
    const op = await resolveOperator(app, req);
    const active = req.user && isDemoEmail(req.user.email) ? personaOf(req.user.email) : null;
    return status(app, op, active);
  });

  // POST /v1/demo/enter { persona }: cambia la sesión a la cuenta demo (crea los datos si faltan).
  app.post('/demo/enter', async (req, reply) => {
    const op = await resolveOperator(app, req);
    const { persona } = DemoEnterInput.parse(req.body);
    const now = app.clock.now();
    const demoUsers = await ensureDemoData(app.db, {
      now,
      termsVersion: app.config.TERMS_VERSION,
    });

    if (op.originToken === null) {
      // Desde la sesión real: se guarda su token en la cookie de origen para poder volver.
      const realToken = req.cookies?.[SESSION_COOKIE];
      const real = realToken ? await sessionUser(app, realToken) : null;
      if (!realToken || !real) throw notFound();
      setOriginCookie(reply, app.config, realToken, real.expiresAt);
    } else if (req.sessionId) {
      // De una persona demo a otra: la sesión demo anterior se borra.
      await app.db.delete(sessions).where(eq(sessions.id, req.sessionId));
    }

    const target = demoUsers[persona];
    const session = await createSession(app.db, target.id, {
      now,
      userAgent: req.headers['user-agent'] ?? null,
    });
    const expiresAt = new Date(now.getTime() + DEMO_SESSION_TTL_MS);
    await app.db
      .update(sessions)
      .set({ expiresAt })
      .where(eq(sessions.id, hashToken(session.token)));
    setSessionCookie(reply, app.config, session.token, expiresAt);
    audit(app, op, 'entrar', persona);
    return status(app, op, persona);
  });

  // POST /v1/demo/exit: vuelve a la cuenta real.
  app.post('/demo/exit', async (req, reply) => {
    const op = await resolveOperator(app, req);
    if (op.originToken && op.originExpiresAt) {
      if (req.sessionId) await app.db.delete(sessions).where(eq(sessions.id, req.sessionId));
      setSessionCookie(reply, app.config, op.originToken, op.originExpiresAt);
      reply.clearCookie(DEMO_ORIGIN_COOKIE, sessionCookieOptions(app.config));
      audit(app, op, 'salir');
    }
    return reply.status(204).send();
  });

  // POST /v1/demo/reset: borra los campos demo y los vuelve a crear como al principio.
  app.post('/demo/reset', async (req) => {
    const op = await resolveOperator(app, req);
    await resetDemoData(app.db, { now: app.clock.now(), termsVersion: app.config.TERMS_VERSION });
    audit(app, op, 'reiniciar');
    const active = req.user && isDemoEmail(req.user.email) ? personaOf(req.user.email) : null;
    return status(app, op, active);
  });
};

export default routes;
