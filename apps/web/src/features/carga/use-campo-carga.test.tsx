// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { LluviaNueva } from './lluvia-form';
import { CAMPO_ID, PLUVIO_ID, renderEs } from './test-utils';
import { campoDesdeFichaLocal } from './use-campo-carga';

const apiMock = vi.fn();
const leerFichaMock = vi.fn();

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
vi.mock('@/lib/offline/fichas', () => ({
  leerFicha: (...a: unknown[]) => leerFichaMock(...a),
}));
vi.mock('@/features/outbox/use-outbox', () => ({
  useOutbox: () => [],
  useAuthBlocked: () => false,
}));

const networkError = () => new ApiError(0, 'network_error', 'sin red');

function ficha(role: string, expiresAt: string | null = null) {
  return {
    campoId: CAMPO_ID,
    savedAt: '2026-12-14T10:00:00.000Z',
    etag: null,
    data: {
      role,
      expiresAt,
      campo: { id: CAMPO_ID, name: 'La Esperanza', modoLotes: false },
      pluviometros: [{ id: PLUVIO_ID, name: 'Pluvio norte' }],
    },
  };
}

beforeEach(() => {
  apiMock.mockReset();
  leerFichaMock.mockReset();
});
afterEach(cleanup);

describe('campoDesdeFichaLocal', () => {
  it('arma campo y rol desde la ficha guardada', async () => {
    leerFichaMock.mockResolvedValue(ficha('editor'));
    const r = await campoDesdeFichaLocal(CAMPO_ID);
    expect(r?.rol).toBe('editor');
    expect(r?.campo.access).toBe('editor');
    expect(r?.campo.name).toBe('La Esperanza');
  });

  it('no sirve si no hay copia o el acceso ya venció', async () => {
    leerFichaMock.mockResolvedValue(null);
    expect(await campoDesdeFichaLocal(CAMPO_ID)).toBeNull();
    leerFichaMock.mockResolvedValue(ficha('editor', '2026-12-01T00:00:00.000Z'));
    expect(await campoDesdeFichaLocal(CAMPO_ID, new Date('2026-12-14T00:00:00Z'))).toBeNull();
  });
});

describe('LluviaNueva sin señal', () => {
  it('abre el formulario con el rol y los pluviómetros de la ficha guardada', async () => {
    leerFichaMock.mockResolvedValue(ficha('responsable'));
    apiMock.mockRejectedValue(networkError());
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    expect(await screen.findByTestId('lluvia-nueva')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Pluvio norte')).toBeTruthy());
  });

  it('un lector sin señal sigue sin poder cargar lluvias', async () => {
    leerFichaMock.mockResolvedValue(ficha('lector'));
    apiMock.mockRejectedValue(networkError());
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    expect(await screen.findByTestId('lluvia-nueva-prohibido')).toBeTruthy();
  });

  it('sin señal y sin copia local muestra el error de carga', async () => {
    leerFichaMock.mockResolvedValue(null);
    apiMock.mockRejectedValue(networkError());
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
