import { createHmac, timingSafeEqual } from 'node:crypto';
import { isDemoEmail } from '@campos/shared/demo';
import type { FastifyRequest } from 'fastify';
import type { Config } from '../../config';
import { AppError } from '../../http/errors';
import type { AuthUser } from '../auth/session';

/** Cookie firmada que prueba que la cuenta ingresó la clave del super admin (30 días). */
export const SUPERADMIN_UNLOCK_COOKIE = 'sa_unlock';
export const UNLOCK_TTL_MS = 30 * 86_400_000;

/** En producción sin clave el modo queda apagado: el email solo no alcanza. */
export const superAdminEnabled = (config: Config) =>
  config.SUPERADMIN_MODE === 'on' &&
  (config.SUPERADMIN_EMAILS?.length ?? 0) > 0 &&
  (config.NODE_ENV !== 'production' || !!config.SUPERADMIN_ACCESS_KEY);

/** HMAC(clave, userId): cambiar `SUPERADMIN_ACCESS_KEY` invalida todas las cookies emitidas. */
export const unlockValue = (key: string, userId: string) =>
  createHmac('sha256', key).update(`superadmin-unlock:${userId}`).digest('base64url');

export const safeEqual = (a: string, b: string) => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

type UserLike = Pick<AuthUser, 'id' | 'email' | 'emailVerifiedAt'>;

/** Email en la lista (nunca una cuenta demo). */
export const isListedSuperAdmin = (config: Config, u: UserLike | null | undefined): u is UserLike =>
  !!u &&
  superAdminEnabled(config) &&
  !isDemoEmail(u.email) &&
  (config.SUPERADMIN_EMAILS ?? []).includes(u.email.toLowerCase());

/** Segundo factor: con clave, la cookie firmada de esa cuenta; sin clave (solo fuera de prod), email verificado. */
export function isUnlocked(config: Config, u: UserLike, req: FastifyRequest) {
  if (!config.SUPERADMIN_ACCESS_KEY) return u.emailVerifiedAt !== null;
  const cookie = req.cookies?.[SUPERADMIN_UNLOCK_COOKIE];
  return !!cookie && safeEqual(cookie, unlockValue(config.SUPERADMIN_ACCESS_KEY, u.id));
}

/** Sesión real (no "ver como") de una cuenta de la lista que ya ingresó la clave. */
export function isSuperAdmin(config: Config, req: FastifyRequest): boolean {
  const u = req.user;
  return !!u && !req.impersonatedBy && isListedSuperAdmin(config, u) && isUnlocked(config, u, req);
}

// Para cualquiera fuera de la lista el modo super admin no existe: siempre el mismo 404.
export const notFound = () => new AppError('not_found', 404, 'No encontrado');
export const locked = () =>
  new AppError('superadmin_locked', 403, 'Ingresá la clave del modo super admin');

/** 404 para cualquiera fuera de la lista; 403 `superadmin_locked` si falta ingresar la clave. */
export function requireSuperAdmin(req: FastifyRequest): AuthUser {
  const config = req.server.config;
  const u = req.user;
  if (!u || req.impersonatedBy || !isListedSuperAdmin(config, u)) throw notFound();
  if (!isUnlocked(config, u, req)) throw locked();
  return u;
}
