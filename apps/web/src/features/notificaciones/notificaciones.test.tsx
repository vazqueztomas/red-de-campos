// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEs } from '../test-render';
import { NotificationBell } from './bell';
import { notificacionesApi } from './client';
import { NotificacionesList } from './notificaciones-list';

let status = 'authenticated';
vi.mock('@/features/auth/auth-provider', () => ({ useAuth: () => ({ status }) }));
vi.mock('./client', () => ({ notificacionesApi: { list: vi.fn(), markRead: vi.fn() } }));
const api = vi.mocked(notificacionesApi);

const n = (over: Record<string, unknown>) => ({
  id: 'n1',
  type: 'access_requested',
  payload: { campoId: 'c1', campoName: 'La Esperanza', solicitanteNombre: 'Ana' },
  readAt: null,
  createdAt: '2026-12-10T12:00:00.000Z',
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  status = 'authenticated';
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('NotificationBell', () => {
  it('muestra el contador de no leídas', async () => {
    api.list.mockResolvedValue({ items: [], unreadCount: 3 });
    renderEs(<NotificationBell />);
    expect((await screen.findByTestId('notification-count')).textContent).toBe('3');
    expect(
      screen.getByRole('link', { name: 'Notificaciones (3 sin leer)' }).getAttribute('href'),
    ).toBe('/notificaciones');
    expect(api.list).toHaveBeenCalledWith({ unread: true, limit: 1 });
  });

  it('sin no leídas no muestra el contador', async () => {
    api.list.mockResolvedValue({ items: [], unreadCount: 0 });
    renderEs(<NotificationBell />);
    await screen.findByRole('link', { name: 'Notificaciones' });
    expect(screen.queryByTestId('notification-count')).toBeNull();
  });

  it('no se muestra ni consulta sin sesión', () => {
    status = 'anonymous';
    renderEs(<NotificationBell />);
    expect(screen.queryByTestId('notification-bell')).toBeNull();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('actualiza el contador periódicamente', async () => {
    vi.useFakeTimers();
    api.list.mockResolvedValueOnce({ items: [], unreadCount: 1 });
    api.list.mockResolvedValue({ items: [], unreadCount: 5 });
    renderEs(<NotificationBell />);
    await act(async () => {});
    expect(screen.getByTestId('notification-count').textContent).toBe('1');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByTestId('notification-count').textContent).toBe('5');
  });
});

describe('NotificacionesList', () => {
  it('lista con texto en español y marca una como leída', async () => {
    api.list.mockResolvedValue({
      items: [n({}), n({ id: 'n2', type: 'access_revoked', readAt: '2026-12-11T00:00:00.000Z' })],
      unreadCount: 1,
    });
    api.markRead.mockResolvedValue({ updated: 1 });
    renderEs(<NotificacionesList />);
    const first = within(await screen.findByTestId('notification-n1'));
    expect(first.getByText('Ana pidió acceso a La Esperanza.')).toBeTruthy();
    expect(first.getByRole('link').getAttribute('href')).toBe('/campos/c1/accesos');
    expect(screen.getByText('Te quitaron el acceso a La Esperanza.')).toBeTruthy();
    fireEvent.click(first.getByRole('button', { name: 'Marcar como leída' }));
    await waitFor(() => expect(api.markRead).toHaveBeenCalledWith({ ids: ['n1'] }));
  });

  it('marca todas como leídas', async () => {
    api.list.mockResolvedValue({ items: [n({})], unreadCount: 2 });
    api.markRead.mockResolvedValue({ updated: 2 });
    renderEs(<NotificacionesList />);
    await screen.findByTestId('notification-n1');
    fireEvent.click(screen.getByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(() => expect(api.markRead).toHaveBeenCalledWith({ all: true }));
  });

  it('estado vacío y filtro de no leídas', async () => {
    api.list.mockResolvedValue({ items: [], unreadCount: 0 });
    renderEs(<NotificacionesList />);
    expect(await screen.findByText('No tenés notificaciones.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Solo sin leer'));
    await waitFor(() => expect(api.list).toHaveBeenLastCalledWith({ unread: true }));
  });
});
