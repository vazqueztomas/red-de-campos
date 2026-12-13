import { z } from 'zod';
import { MemberRole } from './members';

/** Cuánto dura el link (no el acceso). Default: 7 días. */
export const INVITE_LINK_VALID_DAYS = [1, 7, 30] as const;
export const INVITE_LINK_DEFAULT_VALID_DAYS = 7;
/** Tope de personas para un link "para varias personas". */
export const INVITE_LINK_MAX_USES = 50;

export const CreateInviteLinkInput = z
  .object({
    role: MemberRole,
    /** Días de acceso desde que la persona entra; null = sin vencimiento. */
    accessDays: z.number().int().min(1).max(3650).nullable().default(null),
    /** 1 = para una persona (default). */
    maxUses: z.number().int().min(1).max(INVITE_LINK_MAX_USES).default(1),
    validDays: z
      .number()
      .int()
      .refine((d) => (INVITE_LINK_VALID_DAYS as readonly number[]).includes(d), {
        message: 'validDays tiene que ser 1, 7 o 30',
      })
      .default(INVITE_LINK_DEFAULT_VALID_DAYS),
    label: z.string().trim().max(80).optional(),
  })
  // Un link que sirve para varias personas nunca da el rol de responsable (responsable).
  .refine((v) => !(v.role === 'responsable' && v.maxUses > 1), {
    message: 'Un link de responsable es para una sola persona',
    path: ['maxUses'],
  });
export type CreateInviteLinkInput = z.input<typeof CreateInviteLinkInput>;

export const InviteLinkTokenInput = z.object({ token: z.string().min(10).max(200) });

/** Estado público del link, que ve quien lo abre. */
export const InviteLinkStatus = z.enum(['valid', 'expired', 'used', 'revoked', 'not_found']);
export type InviteLinkStatus = z.infer<typeof InviteLinkStatus>;

export interface InviteLinkPreview {
  status: InviteLinkStatus;
  /** Solo si el link existe (aunque haya vencido) y el campo sigue activo. Sin ubicación exacta. */
  campo?: { name: string; localidad: string; area1Name: string | null; area2Name: string | null };
  invitadoPorNombre?: string;
  role?: MemberRole;
  accessDays?: number | null;
  /** El usuario con sesión ya es miembro vigente del campo. */
  alreadyMember?: boolean;
  campoId?: string;
}

export interface InviteLinkItem {
  id: string;
  role: MemberRole;
  accessDays: number | null;
  label: string | null;
  expiresAt: string;
  maxUses: number;
  usesCount: number;
  revokedAt: string | null;
  createdAt: string;
  state: 'active' | 'expired' | 'used' | 'revoked';
  /** Quiénes entraron con este link. */
  uses: Array<{ userId: string; nombre: string; role: MemberRole; createdAt: string }>;
}
