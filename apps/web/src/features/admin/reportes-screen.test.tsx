// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { renderEs } from '../test-render';
import { adminApi, type Reporte } from './client';
import { ReportesScreen } from './reportes-screen';

vi.mock('./client', () => ({ adminApi: { list: vi.fn(), update: vi.fn() } }));
const api = vi.mocked(adminApi);

const REPORTER = '11111111-1111-4111-8111-111111111111';
const reporte: Reporte = {
  id: 'rep1',
  campoId: 'c1',
  campoName: 'La Esperanza',
  campoHidden: false,
  reporterId: REPORTER,
  reporterNombre: 'Carla',
  tipo: 'es_mio',
  detalle: 'Ese campo es mío',
  status: 'abierto',
  nota: null,
  resolvedBy: null,
  resolvedAt: null,
  createdAt: '2026-12-10T12:00:00.000Z',
};

beforeEach(() => {
  vi.resetAllMocks();
  api.list.mockResolvedValue({ items: [reporte] });
  api.update.mockResolvedValue({});
});
afterEach(cleanup);

describe('ReportesScreen', () => {
  it('lista los reportes abiertos', async () => {
    renderEs(<ReportesScreen />);
    const row = within(await screen.findByTestId('reporte-rep1'));
    expect(row.getByText('Ese campo es mío')).toBeTruthy();
    expect(row.getByText('Campo: La Esperanza')).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith('abierto', '/admin/reportes');
  });

  it('cambia de filtro', async () => {
    renderEs(<ReportesScreen />);
    await screen.findByTestId('reporte-rep1');
    fireEvent.click(screen.getByRole('tab', { name: 'Resueltos' }));
    await waitFor(() => expect(api.list).toHaveBeenLastCalledWith('resuelto', '/admin/reportes'));
  });

  it('transferir responsable usa al reportante y resuelve', async () => {
    renderEs(<ReportesScreen />);
    const row = within(await screen.findByTestId('reporte-rep1'));
    const btn = row.getByRole('button', { name: 'Transferir responsable y resolver' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(row.getByRole('button', { name: 'Usar al reportante' }));
    fireEvent.change(row.getByLabelText('Nota (opcional)'), { target: { value: ' ok ' } });
    fireEvent.click(btn);
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        'rep1',
        {
          status: 'resuelto',
          nota: 'ok',
          accion: { tipo: 'transferir_responsable', userId: REPORTER },
        },
        '/admin/reportes',
      ),
    );
    expect(await screen.findByText('Reporte actualizado.')).toBeTruthy();
  });

  it('ocultar campo manda la acción', async () => {
    renderEs(<ReportesScreen />);
    const row = within(await screen.findByTestId('reporte-rep1'));
    fireEvent.click(row.getByRole('button', { name: 'Ocultar campo y resolver' }));
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        'rep1',
        {
          status: 'resuelto',
          nota: undefined,
          accion: { tipo: 'ocultar_campo' },
        },
        '/admin/reportes',
      ),
    );
  });

  it('descartar no manda acción y un error se muestra', async () => {
    api.update.mockRejectedValue(new ApiError(404, 'not_found', 'x'));
    renderEs(<ReportesScreen />);
    const row = within(await screen.findByTestId('reporte-rep1'));
    fireEvent.click(row.getByRole('button', { name: 'Descartar' }));
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        'rep1',
        {
          status: 'descartado',
          nota: undefined,
          accion: undefined,
        },
        '/admin/reportes',
      ),
    );
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se encontró/);
  });
});
