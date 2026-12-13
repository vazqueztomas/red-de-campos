// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { renderEs } from '../test-render';
import { demoApi, reloadAs } from './client';
import { DemoBanner } from './demo-banner';
import { DemoScreen } from './demo-screen';

let user: { email: string; nombre: string } | null = null;
vi.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ status: user ? 'authenticated' : 'anonymous', user }),
}));
vi.mock('./client', () => ({
  demoApi: { status: vi.fn(), enter: vi.fn(), exit: vi.fn(), reset: vi.fn(), unlock: vi.fn() },
  reloadAs: vi.fn(),
}));
const api = vi.mocked(demoApi);

const status = (active: 'responsable' | 'muestreador' | null = null) => ({
  active,
  originEmail: 'yo@example.com',
  personas: [
    { key: 'responsable' as const, nombre: 'Laura Demo', descripcion: 'Dueña' },
    { key: 'muestreador' as const, nombre: 'Martín Demo', descripcion: 'Muestrea' },
  ],
  campos: [{ id: 'c1', name: 'La Demo Grande' }],
});

beforeEach(() => {
  vi.resetAllMocks();
  user = null;
});
afterEach(cleanup);

describe('DemoScreen', () => {
  it('para quien no está habilitado (404) no muestra nada del modo demo', async () => {
    api.status.mockRejectedValue(new ApiError(404, 'not_found', 'No encontrado'));
    renderEs(<DemoScreen />);
    expect(await screen.findByTestId('demo-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('demo-enter-responsable')).toBeNull();
  });

  it('pide la clave si la cuenta está en la lista pero bloqueada', async () => {
    api.status.mockRejectedValue(new ApiError(403, 'demo_locked', 'Ingresá la clave'));
    api.unlock.mockRejectedValueOnce(new ApiError(403, 'invalid_key', 'Clave incorrecta'));
    api.unlock.mockResolvedValueOnce(status());
    renderEs(<DemoScreen />);
    const input = await screen.findByLabelText('Clave');
    fireEvent.change(input, { target: { value: 'mala' } });
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    expect(await screen.findByText('Clave incorrecta.')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'buena' } });
    fireEvent.click(screen.getByRole('button', { name: 'Desbloquear' }));
    expect(await screen.findByTestId('demo-enter-responsable')).toBeTruthy();
    expect(api.unlock).toHaveBeenLastCalledWith('buena');
  });

  it('entra como una persona y recarga la app', async () => {
    api.status.mockResolvedValue(status());
    api.enter.mockResolvedValue(status('muestreador'));
    renderEs(<DemoScreen />);
    fireEvent.click(await screen.findByTestId('demo-enter-muestreador'));
    await waitFor(() => expect(reloadAs).toHaveBeenCalledWith('/'));
    expect(api.enter).toHaveBeenCalledWith('muestreador');
  });

  it('con una persona activa ofrece volver a la cuenta real', async () => {
    api.status.mockResolvedValue(status('responsable'));
    api.exit.mockResolvedValue(undefined);
    renderEs(<DemoScreen />);
    expect(await screen.findByText('Ahora estás viendo como: Laura Demo')).toBeTruthy();
    expect((screen.getByTestId('demo-enter-responsable') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('demo-exit'));
    await waitFor(() => expect(api.exit).toHaveBeenCalled());
  });
});

describe('DemoBanner', () => {
  it('no aparece para cuentas reales', () => {
    user = { email: 'yo@example.com', nombre: 'Yo' };
    renderEs(<DemoBanner />);
    expect(screen.queryByTestId('demo-banner')).toBeNull();
  });

  it('aparece con una cuenta demo', () => {
    user = { email: 'responsable@demo.tranquera.invalid', nombre: 'Laura Demo' };
    renderEs(<DemoBanner />);
    expect(screen.getByTestId('demo-banner').textContent).toContain(
      'Modo demo: estás viendo como Laura Demo.',
    );
  });
});
