// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEs } from '@/features/test-render';
import { ApiError } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';
import { countOpinionesPendientes, flushOpiniones } from '@/lib/offline/opiniones';
import { OpinionForm } from './opinion-form';
import { pantallaDe } from './opinion-link';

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
let status = 'anonymous';
vi.mock('@/features/auth/auth-provider', () => ({ useAuth: () => ({ status }) }));

beforeEach(async () => {
  status = 'anonymous';
  apiMock.mockReset();
  await clearOfflineData();
});
afterEach(cleanup);

describe('pantallaDe', () => {
  it('resume la ruta en un nombre corto', () => {
    expect(pantallaDe('/')).toBe('inicio');
    expect(pantallaDe('/campos/123/lluvias/nueva')).toBe('campos');
    expect(pantallaDe('/recorrido')).toBe('recorrido');
  });
});

describe('formulario de opinión', () => {
  it('pide elegir una carita antes de enviar', async () => {
    renderEs(<OpinionForm pantalla="inicio" />);
    fireEvent.click(screen.getByTestId('opinion-enviar'));
    expect((await screen.findByRole('alert')).textContent).toContain('Elegí una carita');
    expect(apiMock).not.toHaveBeenCalled();
  });

  it('envía puntaje, tipo, texto y contacto (sin sesión)', async () => {
    apiMock.mockResolvedValue({ ok: true });
    renderEs(<OpinionForm pantalla="inicio" />);
    fireEvent.click(screen.getByTestId('puntaje-4'));
    fireEvent.click(screen.getByLabelText('Una idea'));
    fireEvent.change(screen.getByTestId('opinion-mensaje'), { target: { value: 'Más mapas' } });
    fireEvent.click(screen.getByLabelText('Pueden contactarme por esto'));
    fireEvent.change(screen.getByLabelText(/¿Cómo te contactamos/), {
      target: { value: 'a@b.com' },
    });
    fireEvent.click(screen.getByTestId('opinion-enviar'));
    expect(await screen.findByTestId('opinion-gracias')).toBeTruthy();
    const [path, opts] = apiMock.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(path).toBe('/opiniones');
    expect(opts.body).toMatchObject({
      puntaje: 4,
      tipo: 'idea',
      mensaje: 'Más mapas',
      contactoOk: true,
      contacto: 'a@b.com',
      pantalla: 'inicio',
    });
    expect(typeof opts.body.clientId).toBe('string');
  });

  it('con sesión no pide contacto: usa el email de la cuenta', () => {
    status = 'authenticated';
    renderEs(<OpinionForm />);
    fireEvent.click(screen.getByLabelText('Pueden contactarme por esto'));
    expect(screen.queryByLabelText(/¿Cómo te contactamos/)).toBeNull();
    expect(screen.getByText(/email de tu cuenta/)).toBeTruthy();
  });

  it('sin señal la guarda y la reenvía al volver la conexión', async () => {
    apiMock.mockRejectedValue(new ApiError(0, 'network_error', 'sin red'));
    renderEs(<OpinionForm />);
    fireEvent.click(screen.getByTestId('puntaje-5'));
    fireEvent.click(screen.getByTestId('opinion-enviar'));
    expect(await screen.findByText('Guardamos tu opinión')).toBeTruthy();
    expect(await countOpinionesPendientes()).toBe(1);

    apiMock.mockReset();
    apiMock.mockResolvedValue({ ok: true });
    expect(await flushOpiniones()).toBe(1);
    await waitFor(async () => expect(await countOpinionesPendientes()).toBe(0));
  });

  it('si el servidor limita los envíos, avisa y no la guarda', async () => {
    apiMock.mockRejectedValue(new ApiError(429, 'rate_limited', 'x'));
    renderEs(<OpinionForm />);
    fireEvent.click(screen.getByTestId('puntaje-3'));
    fireEvent.click(screen.getByTestId('opinion-enviar'));
    expect((await screen.findByRole('alert')).textContent).toContain('Mandaste varias opiniones');
    expect(await countOpinionesPendientes()).toBe(0);
  });
});
