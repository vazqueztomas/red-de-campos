// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LluviaNueva } from '@/features/carga/lluvia-form';
import { CAMPO_ID, campoFixture, renderEs } from '@/features/carga/test-utils';
import { ApiError } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';
import { listOutbox } from '@/lib/offline/outbox';
import { OutboxIndicator } from './outbox-indicator';

const apiMock = vi.fn();
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (...a: unknown[]) => apiMock(...a) };
});
vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: 'u' } }),
}));

let online = false;
function route(path: string, opts?: { method?: string }) {
  if (path === `/campos/${CAMPO_ID}`) return campoFixture('responsable');
  if (path.endsWith('/pluviometros')) return { pluviometros: [] };
  if (opts?.method === 'PUT') {
    if (!online) throw new ApiError(0, 'network_error', 'sin red');
    return { id: path.split('/').pop(), fecha: '2026-01-10', mm: 12, pluviometroId: null };
  }
  return {};
}

beforeEach(async () => {
  online = false;
  apiMock.mockReset();
  apiMock.mockImplementation(async (p: string, o?: { method?: string }) => route(p, o));
  await clearOfflineData();
});
afterEach(cleanup);

describe('lluvia offline', () => {
  it('sin conexión queda pendiente, se ve en el indicador y se envía al reintentar', async () => {
    renderEs(
      <>
        <OutboxIndicator />
        <LluviaNueva campoId={CAMPO_ID} />
      </>,
    );
    const mm = await screen.findByLabelText(/Milímetros/);
    fireEvent.change(mm, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lluvia' }));

    expect(await screen.findByTestId('lluvia-pendiente')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId('outbox-item')).toHaveLength(1));
    expect((await screen.findByTestId('outbox-indicator')).textContent).toContain(
      '1 registro pendiente de envío',
    );
    expect((await listOutbox())[0]?.mm).toBe(12);

    online = true;
    fireEvent.click(screen.getAllByRole('button', { name: 'Reintentar' })[0] as HTMLElement);
    await waitFor(async () => expect(await listOutbox()).toHaveLength(0));
    await waitFor(() => expect(screen.queryByTestId('outbox-indicator')).toBeNull());
    const puts = apiMock.mock.calls.filter((c) => (c[1] as { method?: string })?.method === 'PUT');
    // Un intento offline y uno online, con el mismo UUID.
    expect(puts).toHaveLength(2);
    expect(puts[0]?.[0]).toBe(puts[1]?.[0]);
  });
});
