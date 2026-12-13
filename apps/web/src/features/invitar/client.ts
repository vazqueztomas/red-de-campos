import type {
  CreateInviteLinkInput,
  InviteLinkItem,
  InviteLinkPreview,
} from '@campos/shared/invite-links';
import type { MemberRole } from '@campos/shared/members';
import { api } from '@/lib/api';

export interface CreatedLink {
  id: string;
  url: string;
  expiresAt: string;
}

export const invitarApi = {
  list: (campoId: string) => api<{ links: InviteLinkItem[] }>(`/campos/${campoId}/invite-links`),
  create: (campoId: string, body: CreateInviteLinkInput) =>
    api<CreatedLink>(`/campos/${campoId}/invite-links`, { method: 'POST', body }),
  renew: (campoId: string, linkId: string) =>
    api<CreatedLink>(`/campos/${campoId}/invite-links/${linkId}/renew`, { method: 'POST' }),
  revoke: (campoId: string, linkId: string) =>
    api(`/campos/${campoId}/invite-links/${linkId}`, { method: 'DELETE' }),
  preview: (token: string) =>
    api<InviteLinkPreview>('/invite-links/preview', { method: 'POST', body: { token } }),
  accept: (token: string) =>
    api<{ campoId: string; campoName: string; role: MemberRole; joined: boolean }>(
      '/invite-links/accept',
      { method: 'POST', body: { token } },
    ),
};
