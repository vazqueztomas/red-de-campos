import type { NotificationDto } from '@campos/shared/notifications';
import { api } from '@/lib/api';

export interface NotificationsResponse {
  items: NotificationDto[];
  unreadCount: number;
}

export const notificacionesApi = {
  list: (opts: { unread?: boolean; limit?: number } = {}) =>
    api<NotificationsResponse>('/notifications', {
      query: { unread: opts.unread ? true : undefined, limit: opts.limit },
    }),
  markRead: (body: { ids: string[] } | { all: true }) =>
    api<{ updated: number }>('/notifications/read', { method: 'POST', body }),
};
