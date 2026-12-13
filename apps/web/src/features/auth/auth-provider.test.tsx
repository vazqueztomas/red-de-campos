// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';

const api = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => api(...a),
}));
const clearOfflineData = vi.fn(async () => {});
vi.mock('@/lib/offline', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/me-cache')>()),
  clearOfflineData: () => clearOfflineData(),
}));

import { readCachedMe, writeCachedMe } from '@/lib/offline/me-cache';
import { AuthProvider, useAuth } from './auth-provider';

function Estado() {
  const { status, user } = useAuth();
  return <p data-testid="estado">{`${status}:${user?.email ?? ''}`}</p>;
}
const renderAuth = () =>
  render(
    <AuthProvider>
      <Estado />
    </AuthProvider>,
  );
const me = { id: 'u1', email: 'a@b.test', nombre: 'A', isAdmin: false };

beforeEach(() => {
  api.mockReset();
  clearOfflineData.mockClear();
  localStorage.clear();
});
afterEach(cleanup);

describe('AuthProvider', () => {
  it('guarda el último /me exitoso', async () => {
    api.mockResolvedValue(me);
    renderAuth();
    await waitFor(() =>
      expect(screen.getByTestId('estado').textContent).toBe('authenticated:a@b.test'),
    );
    expect(readCachedMe()).toEqual(me);
  });

  it('arranque sin conexión con sesión previa: sigue autenticado (no manda al login)', async () => {
    writeCachedMe(me);
    api.mockRejectedValue(new ApiError(0, 'network_error', 'sin red'));
    renderAuth();
    await waitFor(() =>
      expect(screen.getByTestId('estado').textContent).toBe('authenticated:a@b.test'),
    );
  });

  it('sin conexión y sin sesión previa: anónimo', async () => {
    api.mockRejectedValue(new ApiError(0, 'network_error', 'sin red'));
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('estado').textContent).toBe('anonymous:'));
  });

  it('401: anónimo y borra los datos locales', async () => {
    writeCachedMe(me);
    api.mockRejectedValue(new ApiError(401, 'unauthorized', 'no'));
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('estado').textContent).toBe('anonymous:'));
    expect(clearOfflineData).toHaveBeenCalled();
  });
});
