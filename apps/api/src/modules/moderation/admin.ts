import type { FastifyRequest } from 'fastify';
import { AppError } from '../../http/errors';
import { type AuthUser, requireUser } from '../auth/session';
import { isSuperAdmin } from '../superadmin/gate';

/** 401 sin sesión, 403 si el usuario no es admin (el super admin desbloqueado también pasa). */
export function requireAdmin(req: FastifyRequest): AuthUser {
  const user = requireUser(req);
  if (req.impersonatedBy) throw new AppError('forbidden', 403, 'Solo para administradores');
  if (!user.isAdmin && !isSuperAdmin(req.server.config, req))
    throw new AppError('forbidden', 403, 'Solo para administradores');
  return user;
}
