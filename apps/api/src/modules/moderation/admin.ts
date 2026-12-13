import type { FastifyRequest } from 'fastify';
import { AppError } from '../../http/errors';
import { type AuthUser, requireUser } from '../auth/session';

/** 401 sin sesión, 403 si el usuario no es admin. */
export function requireAdmin(req: FastifyRequest): AuthUser {
  const user = requireUser(req);
  if (!user.isAdmin) throw new AppError('forbidden', 403, 'Solo para administradores');
  return user;
}
