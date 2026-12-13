// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { DecidirScreen } from './decidir-screen';
import { renderIntl } from './test-utils';

const TOKEN = 'tok_1234567890abcdef';
let search = `token=${TOKEN}`;
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const PREVIEW = {
  solicitante: { nombre: 'Ana', actividad: 'agronomo', empresa: 'AgroSur' },
  campo: { id: 'c1', name: 'La Unión' },
  message: 'Hola, soy asesora',
  expiresAt: '2026-12-20T00:00:00Z',
};

beforeEach(() => {
  search = `token=${TOKEN}`;
  apiMock.mockReset();
});
afterEach(cleanup);

describe('/acceso/decidir', () => {
  it('al abrir solo muestra el resumen vía preview-by-token y NO decide', async () => {
    apiMock.mockResolvedValueOnce(PREVIEW);
    renderIntl(<DecidirScreen />);
    expect(await screen.findByText('Ana pide acceso a La Unión.')).toBeTruthy();
    expect(screen.getByText(/Hola, soy asesora/)).toBeTruthy();
    expect(screen.getByText('Empresa: AgroSur')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledWith('/access-requests/preview-by-token', {
      method: 'POST',
      body: { token: TOKEN },
    });
  });

  it('aprueba con vencimiento de 30 días (default)', async () => {
    apiMock.mockResolvedValueOnce(PREVIEW).mockResolvedValueOnce({ id: 'r1', status: 'approved' });
    renderIntl(<DecidirScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Aprobar' }));
    await waitFor(() => expect(screen.getByTestId('decidir-resultado')).toBeTruthy());
    expect(apiMock).toHaveBeenLastCalledWith('/access-requests/decide-by-token', {
      method: 'POST',
      body: { token: TOKEN, decision: 'approve', expiresInDays: 30 },
    });
    expect(screen.getByTestId('decidir-resultado').textContent).toContain('Aprobaste');
  });

  it('aprueba sin vencimiento (expiresInDays null)', async () => {
    apiMock.mockResolvedValueOnce(PREVIEW).mockResolvedValueOnce({ id: 'r1', status: 'approved' });
    renderIntl(<DecidirScreen />);
    fireEvent.click(await screen.findByLabelText('Sin vencimiento'));
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }));
    await waitFor(() => expect(screen.getByTestId('decidir-resultado')).toBeTruthy());
    expect(apiMock).toHaveBeenLastCalledWith('/access-requests/decide-by-token', {
      method: 'POST',
      body: { token: TOKEN, decision: 'approve', expiresInDays: null },
    });
  });

  it('el link del email (decision=approve&dias=0) solo preselecciona: no decide hasta confirmar', async () => {
    search = `token=${TOKEN}&decision=approve&dias=0`;
    apiMock.mockResolvedValueOnce(PREVIEW);
    renderIntl(<DecidirScreen />);
    const sin = (await screen.findByLabelText('Sin vencimiento')) as HTMLInputElement;
    expect(sin.checked).toBe(true);
    expect(apiMock).toHaveBeenCalledTimes(1);
  });

  it('rechaza sin mandar vencimiento', async () => {
    apiMock.mockResolvedValueOnce(PREVIEW).mockResolvedValueOnce({ id: 'r1', status: 'rejected' });
    renderIntl(<DecidirScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rechazar' }));
    await waitFor(() => expect(screen.getByTestId('decidir-resultado')).toBeTruthy());
    expect(apiMock).toHaveBeenLastCalledWith('/access-requests/decide-by-token', {
      method: 'POST',
      body: { token: TOKEN, decision: 'reject' },
    });
  });

  it('token inválido o vencido (400)', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(400, 'invalid_token', 'x'));
    renderIntl(<DecidirScreen />);
    expect((await screen.findByRole('alert')).textContent).toContain('no es válido o venció');
  });

  it('ya decidida (409) al confirmar', async () => {
    apiMock
      .mockResolvedValueOnce(PREVIEW)
      .mockRejectedValueOnce(new ApiError(409, 'not_pending', 'x'));
    renderIntl(<DecidirScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Aprobar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('ya fue decidida');
  });

  it('sin token no llama a la API', () => {
    search = '';
    renderIntl(<DecidirScreen />);
    expect(screen.getByRole('alert').textContent).toContain('Falta el enlace');
    expect(apiMock).not.toHaveBeenCalled();
  });
});
