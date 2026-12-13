import type { MemberRole } from '@campos/shared/members';

export interface Member {
  userId: string;
  nombre: string;
  email: string;
  actividad: string | null;
  role: MemberRole;
  expiresAt: string | null;
  grantedBy: string | null;
  createdAt: string;
  expired: boolean;
}

export interface AccessRequestItem {
  id: string;
  campoId: string;
  userId: string;
  message: string | null;
  status: string;
  decidedAt: string | null;
  createdAt: string;
  solicitante: {
    id: string;
    nombre: string;
    actividad: string | null;
    empresa: string | null;
  };
}

export interface PendingInvitation {
  id: string;
  email: string;
  role: MemberRole;
  expiresAtAccess: string | null;
  tokenExpiresAt: string;
  createdAt: string;
}

/** Opciones de vencimiento para aprobar una solicitud: `undefined` = default del rol. */
export type ExpiryChoice = 'default' | '30' | '90' | '365' | 'none';

export function expiryChoiceToDays(choice: ExpiryChoice): number | null | undefined {
  if (choice === 'default') return undefined;
  if (choice === 'none') return null;
  return Number(choice);
}
