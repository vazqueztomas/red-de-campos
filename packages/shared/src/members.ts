import { z } from 'zod';

export const MemberRole = z.enum(['responsable', 'editor', 'lector']);
export type MemberRole = z.infer<typeof MemberRole>;

/** `expiresAt`: fecha ISO de fin del acceso; null o ausente = sin vencimiento. */
const ExpiresAt = z.string().datetime({ offset: true }).nullable();

export const InviteInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: MemberRole,
  expiresAt: ExpiresAt.optional(),
});
export type InviteInput = z.infer<typeof InviteInput>;

export const UpdateMemberInput = z
  .object({ role: MemberRole.optional(), expiresAt: ExpiresAt.optional() })
  .refine((v) => v.role !== undefined || v.expiresAt !== undefined, {
    message: 'Indicá role o expiresAt',
  });
export type UpdateMemberInput = z.infer<typeof UpdateMemberInput>;

export const AcceptInvitationInput = z.object({ token: z.string().min(1).max(200) });
export type AcceptInvitationInput = z.infer<typeof AcceptInvitationInput>;
