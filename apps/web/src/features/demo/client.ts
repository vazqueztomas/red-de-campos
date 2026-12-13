import { type DemoPersona, DemoStatus } from '@campos/shared/demo';
import { api } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';

export const demoApi = {
  status: () => api('/demo', { schema: DemoStatus }),
  enter: (persona: DemoPersona) =>
    api('/demo/enter', { method: 'POST', body: { persona }, schema: DemoStatus }),
  exit: () => api('/demo/exit', { method: 'POST' }),
  unlock: (key: string) =>
    api('/demo/unlock', { method: 'POST', body: { key }, schema: DemoStatus }),
  reset: () => api('/demo/reset', { method: 'POST', schema: DemoStatus }),
};

/**
 * Tras cambiar de cuenta se borra lo guardado offline (fichas y outbox del usuario anterior) y se
 * recarga la app entera, así ninguna pantalla queda con datos de la otra persona.
 */
export async function reloadAs(path: string) {
  await clearOfflineData().catch(() => undefined);
  window.location.assign(path);
}
