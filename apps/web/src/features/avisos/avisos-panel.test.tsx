// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEs } from '../test-render';
import { AvisosPanel } from './avisos-panel';
import { avisosApi } from './client';

vi.mock('./client', () => ({
  avisosApi: { state: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), setPreferences: vi.fn() },
}));
const api = vi.mocked(avisosApi);

const groups = {
  solicitudes: true,
  accesos: true,
  lluvia: true,
  pronostico: true,
  recordatorios: true,
};
const state = (over: Record<string, unknown> = {}) => ({
  configured: true,
  publicKey: 'AQID',
  devices: 0,
  groups,
  ...over,
});

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Un navegador con Push: jsdom no trae PushManager, Notification ni service worker. */
function stubPushBrowser(subscribed: boolean) {
  const sub = { endpoint: 'https://push.example/1', toJSON: () => ({}), unsubscribe: vi.fn() };
  const reg = {
    pushManager: { getSubscription: vi.fn(async () => (subscribed ? sub : null)) },
  };
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'default', requestPermission: vi.fn() });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: async () => reg, ready: Promise.resolve(reg) },
  });
}

describe('AvisosPanel', () => {
  it('sin claves en el servidor avisa que no están disponibles', async () => {
    api.state.mockResolvedValue(state({ configured: false, publicKey: null }));
    renderEs(<AvisosPanel />);
    expect(await screen.findByTestId('avisos-unavailable')).toBeTruthy();
  });

  it('en un navegador sin Push no ofrece activar', async () => {
    api.state.mockResolvedValue(state());
    renderEs(<AvisosPanel />);
    expect(await screen.findByText(/no permite avisos/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Activar avisos' })).toBeNull();
  });

  it('con Push y sin suscripción ofrece activar (no pide permiso solo)', async () => {
    stubPushBrowser(false);
    api.state.mockResolvedValue(state());
    renderEs(<AvisosPanel />);
    expect(await screen.findByRole('button', { name: 'Activar avisos' })).toBeTruthy();
    expect(Notification.requestPermission).not.toHaveBeenCalled();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('suscripto: muestra los grupos y guarda el cambio', async () => {
    stubPushBrowser(true);
    api.state.mockResolvedValue(state({ devices: 1 }));
    api.setPreferences.mockResolvedValue(
      state({ devices: 1, groups: { ...groups, lluvia: false } }),
    );
    renderEs(<AvisosPanel />);
    const box = await screen.findByRole('checkbox', { name: /Lluvia cargada/ });
    fireEvent.click(box);
    await waitFor(() => expect(api.setPreferences).toHaveBeenCalledWith({ lluvia: false }));
    await waitFor(() => expect((box as HTMLInputElement).checked).toBe(false));
    expect(screen.getByRole('button', { name: 'Desactivar en este dispositivo' })).toBeTruthy();
  });
});
