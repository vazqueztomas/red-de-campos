import { createHash, randomBytes } from 'node:crypto';
import type { CookieSerializeOptions } from '@fastify/cookie';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../../config';
import type { DbOrTx } from '../../db/client';
import { sessions, users } from '../../db/schema';
import { AppError } from '../../http/errors';

export const SESSION_COOKIE = 'sid';
/** Modo demo: token de la sesión real mientras se navega como una cuenta demo. */
export const DEMO_ORIGIN_COOKIE = 'sid_demo_origin';
/** Modo super admin: token de la sesión real mientras se "ve como" otro usuario (solo lectura). */
export const SUPERADMIN_ORIGIN_COOKIE = 'sid_sa_origin';
export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;

/** Usuario autenticado (nunca incluye password_hash). */
export type AuthUser = Omit<typeof users.$inferSelect, 'passwordHash'>;

declare module 'fastify' {
  interface FastifyRequest {
    /** Lo setea el hook `resolveSession`; null si no hay sesión válida. */
    user: AuthUser | null;
    /** id (hash) de la sesión actual, para el logout. */
    sessionId: string | null;
    /** Sesión "ver como" del super admin (solo lectura): id del super admin que la abrió. */
    impersonatedBy: string | null;
  }
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Crea la sesión: guarda sha256(token) y vence a los 30 días. El token en claro va solo en la cookie. */
export async function createSession(
  db: DbOrTx,
  userId: string,
  opts: { now: Date; userAgent?: string | null },
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(opts.now.getTime() + SESSION_TTL_MS);
  await db
    .insert(sessions)
    .values({ id: hashToken(token), userId, expiresAt, userAgent: opts.userAgent ?? null });
  return { token, expiresAt };
}

/** Opciones de la cookie `sid`: httpOnly, SameSite=Lax y Secure en producción. */
export function sessionCookieOptions(config: Config, expires?: Date): CookieSerializeOptions {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.NODE_ENV === 'production',
    ...(expires ? { expires } : {}),
  };
}

export function setSessionCookie(
  reply: FastifyReply,
  config: Config,
  token: string,
  expires: Date,
) {
  reply.setCookie(SESSION_COOKIE, token, sessionCookieOptions(config, expires));
}

export function clearSessionCookie(reply: FastifyReply, config: Config) {
  reply.clearCookie(SESSION_COOKIE, sessionCookieOptions(config));
}

/** Hook `onRequest`: resuelve la cookie `sid` a `req.user` (o null). Sesión vencida = sin sesión. */
export function registerResolveSession(app: FastifyInstance) {
  app.decorateRequest('user', null);
  app.decorateRequest('sessionId', null);
  app.decorateRequest('impersonatedBy', null);
  app.addHook('onRequest', async (req: FastifyRequest) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) return;
    const id = hashToken(token);
    const [row] = await app.db
      .select({
        id: users.id,
        email: users.email,
        nombre: users.nombre,
        telefono: users.telefono,
        actividad: users.actividad,
        empresa: users.empresa,
        isAdmin: users.isAdmin,
        emailVerifiedAt: users.emailVerifiedAt,
        suspendedAt: users.suspendedAt,
        suspendedReason: users.suspendedReason,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
        impersonatedBy: sessions.impersonatedBy,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      // Una cuenta suspendida no tiene sesión válida.
      .where(
        and(
          eq(sessions.id, id),
          gt(sessions.expiresAt, app.clock.now()),
          isNull(users.suspendedAt),
        ),
      );
    if (row) {
      const { impersonatedBy, ...user } = row;
      req.user = user;
      req.sessionId = id;
      req.impersonatedBy = impersonatedBy;
      // "Ver como" es de solo lectura: solo se permite leer, cerrar sesión o volver a la cuenta real.
      if (
        impersonatedBy &&
        !READ_METHODS.has(req.method) &&
        !IMPERSONATION_WRITE_OK.has(pathOf(req))
      ) {
        throw new AppError('read_only', 403, 'Estás viendo como otra persona: solo lectura');
      }
    }
  });
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const IMPERSONATION_WRITE_OK = new Set(['/v1/superadmin/impersonate/exit', '/v1/auth/logout']);
const pathOf = (req: FastifyRequest) => req.url.split('?')[0] ?? req.url;

/** Para las rutas que exigen sesión: 401 `unauthorized` si no hay. */
export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw new AppError('unauthorized', 401, 'Necesitás iniciar sesión');
  return req.user;
}
