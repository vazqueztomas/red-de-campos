import type { PushGroup, PushPreferencesInput, PushStateDto } from '@campos/shared/push';
import { api } from '@/lib/api';

export const avisosApi = {
  state: () => api<PushStateDto>('/push'),
  subscribe: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    api<PushStateDto>('/push/subscribe', {
      method: 'POST',
      body: { ...sub, userAgent: navigator.userAgent.slice(0, 300) },
    }),
  unsubscribe: (endpoint: string) =>
    api<PushStateDto>('/push/unsubscribe', { method: 'POST', body: { endpoint } }),
  setPreferences: (prefs: PushPreferencesInput) =>
    api<PushStateDto>('/push/preferences', { method: 'PUT', body: prefs }),
};

export type { PushGroup, PushStateDto };
