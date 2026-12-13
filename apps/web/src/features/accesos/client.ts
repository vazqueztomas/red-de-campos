import type { MemberRole } from '@campos/shared/members';
import { api } from '@/lib/api';
import type { AccessRequestItem, Member, PendingInvitation } from './types';

export const accesosApi = {
  requests: (campoId: string) =>
    api<{ items: AccessRequestItem[] }>(`/campos/${campoId}/access-requests`, {
      query: { status: 'pending' },
    }),
  decide: (
    requestId: string,
    body:
      | { decision: 'reject' }
      | { decision: 'approve'; role: 'lector' | 'editor'; expiresInDays?: number | null },
  ) => api(`/access-requests/${requestId}/decision`, { method: 'POST', body }),
  members: (campoId: string) => api<{ members: Member[] }>(`/campos/${campoId}/members`),
  updateMember: (
    campoId: string,
    userId: string,
    body: { role?: MemberRole; expiresAt?: string | null },
  ) => api(`/campos/${campoId}/members/${userId}`, { method: 'PATCH', body }),
  revokeMember: (campoId: string, userId: string) =>
    api(`/campos/${campoId}/members/${userId}`, { method: 'DELETE' }),
  invitations: (campoId: string) =>
    api<{ invitations: PendingInvitation[] }>(`/campos/${campoId}/invitations`),
  invite: (campoId: string, body: { email: string; role: MemberRole; expiresAt?: string | null }) =>
    api<{
      status: 'invited' | 'member_added' | 'member_updated';
      /** Solo sin email (MAIL_DRIVER=off): link para que el responsable lo comparta. */
      inviteUrl?: string;
    }>(`/campos/${campoId}/invitations`, { method: 'POST', body }),
  acceptInvitation: (token: string) =>
    api<{ campoId: string; campoName: string; role: MemberRole }>('/invitations/accept', {
      method: 'POST',
      body: { token },
    }),
};
