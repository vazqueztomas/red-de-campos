import type { RouteAccess } from '@/lib/routes';
import type { AuthStatus, MeUser } from './auth-provider';

export type GuardDecision = 'allow' | 'wait' | 'login' | 'forbidden';

/** Decisión pura del guard de rutas (testeable sin React). */
export function decideAccess(
  access: RouteAccess | undefined,
  status: AuthStatus,
  user: MeUser | null,
): GuardDecision {
  // Ruta desconocida (404 de Next) o pública: se deja pasar.
  if (!access || access === 'public') return 'allow';
  if (status === 'loading') return 'wait';
  if (status === 'anonymous') return 'login';
  if (access === 'admin' && !user?.isAdmin) return 'forbidden';
  return 'allow';
}
