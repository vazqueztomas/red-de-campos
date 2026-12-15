// @vitest-environment jsdom
import type { CompararResponse } from '@campos/shared/comparar';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { ApiError } from '@/lib/api';
import { CompararTab } from './comparar-tab';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const FUENTE = { nombre: 'NASA POWER', url: 'x', licencia: 'CC BY 4.0', resolucion: '0,5°' };
const meses = (base: number) =>
  Array.from({ length: 12 }, (_, i) => ({
    mes: `${2025 + Math.floor((6 + i) / 12)}-${String(((6 + i) % 12) + 1).padStart(2, '0')}`,
    mm: base + i,
  }));
const campana = (c: string, total: number, extra: object = {}) => ({
  campana: c,
  desde: '2025-07-01',
  hasta: '2026-06-30',
  parcial: false,
  totalMm: total,
  diasConLluvia: 80,
  diasConDato: 365,
  diasEstimados: 20,
  mensual: meses(40),
  acumulado: [0, 10, 20],
  ...extra,
});
const DATA: CompararResponse = {
  fuente: FUENTE,
  estado: 'ok',
  incluyePluviometros: true,
  campanaActual: '2026/27',
  disponibles: ['2026/27', '2025/26', '2024/25', '2023/24'],
  campanas: [
    campana('2026/27', 120, { parcial: true, acumulado: [0, 5, 10] }),
    campana('2025/26', 900),
    campana('2024/25', 800),
  ],
  normal: { campanas: 8, totalMm: 850, mensual: Array(12).fill(70) },
  lotes: [
    {
      loteId: 'l1',
      nombre: 'Lote Norte',
      cultivos: [
        {
          campana: '2025/26',
          cultivo: 'soja',
          fechaSiembra: '2025-10-10',
          fechaCosecha: '2026-04-10',
          rindeKgHa: 3400,
          cicloMm: 612,
          cicloEstimado: true,
        },
        {
          campana: '2024/25',
          cultivo: 'maíz',
          fechaSiembra: null,
          fechaCosecha: null,
          rindeKgHa: 9000,
          cicloMm: null,
          cicloEstimado: false,
        },
      ],
    },
  ],
};

beforeEach(() => {
  apiMock.mockReset();
});
afterEach(cleanup);

describe('CompararTab', () => {
  it('pide las campañas por defecto y muestra resumen, gráficos y cultivos por lote', async () => {
    apiMock.mockResolvedValue(DATA);
    renderIntl(<CompararTab campoId="c1" />);
    await waitFor(() => expect(screen.getByTestId('comparar-lluvias')).toBeTruthy());
    expect(apiMock).toHaveBeenCalledWith(
      '/campos/c1/comparar',
      expect.objectContaining({ query: { campanas: undefined } }),
    );
    expect(screen.getAllByTestId('comparar-fila')).toHaveLength(3);
    expect(screen.getAllByTestId('comparar-linea')).toHaveLength(3);
    expect(screen.getByTestId('comparar-mensual')).toBeTruthy();
    expect(screen.getByText(/Promedio de 8 campañas completas/)).toBeTruthy();
    expect(screen.getByText('Lote Norte')).toBeTruthy();
    expect(screen.getByText(/3400 kg\/ha|3\.400 kg\/ha/)).toBeTruthy();
    expect(screen.getByText(/612 mm en el ciclo \(con días estimados\)/)).toBeTruthy();
    // 2025/26 (900) contra 2024/25 (800): +13 %
    expect(screen.getByText('+13 %')).toBeTruthy();
  });

  it('al sacar una campaña vuelve a pedir con las elegidas', async () => {
    apiMock.mockResolvedValue(DATA);
    renderIntl(<CompararTab campoId="c1" />);
    await waitFor(() => expect(screen.getAllByTestId('comparar-chip')).toHaveLength(4));
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2)); // default + elegidas
    fireEvent.click(screen.getByRole('button', { name: '2024/25' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith(
        '/campos/c1/comparar',
        expect.objectContaining({ query: { campanas: '2026/27,2025/26' } }),
      ),
    );
  });

  it('con el historial todavía cargando avisa', async () => {
    apiMock.mockResolvedValue({ ...DATA, estado: 'cargando', normal: null });
    renderIntl(<CompararTab campoId="c1" />);
    await waitFor(() => expect(screen.getByText(/Estamos trayendo el historial/)).toBeTruthy());
  });

  it('sin red lo dice', async () => {
    apiMock.mockImplementation(() => Promise.reject(new ApiError(0, 'network', 'sin red')));
    renderIntl(<CompararTab campoId="c1" />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Sin conexión/));
  });
});
