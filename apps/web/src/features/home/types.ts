import type { FullCampo } from '@campos/shared/campos';
import type { MemberRole } from '@campos/shared/members';

/** Item de `GET /v1/me/campos`: la ficha completa más el rol vigente y su vencimiento. */
export interface MiCampo extends FullCampo {
  role: MemberRole;
  expiresAt: string | null;
}

const DAY_MS = 86_400_000;

/** Días enteros (redondeados hacia arriba) hasta el vencimiento; null si no vence. */
export function daysUntil(expiresAt: string | null, now: Date): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS));
}
