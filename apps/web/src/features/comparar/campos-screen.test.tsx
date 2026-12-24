// @vitest-environment jsdom
import type { CompararCamposResponse } from '@campos/shared/comparar';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { CompararCamposScreen } from './campos-screen';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const lluvia = (total: number) => ({
  campana: '2025/26',
  desde: '2025-07-01',
  hasta: '2026-06-30',
  parcial: false,
  totalMm: total,
  diasConLluvia: 80,
  diasConDato: 365,
  diasEstimados: 10,
  mensual: [],
  acumulado: [],
});
const act = (rinde: number) => ({
  campana: '2025/26',
  laboresHechas: { siembra: 1 },
  laboresPlanificadas: 0,
  visitas: 2,
  novedades: 0,
  analisisSuelo: 0,
  lotesConCultivo: 1,
  haSembradas: 100,
  rindePromedioKgHa: rinde,
  porCultivo: [{ cultivo: 'soja', lotes: 1, ha: 100, rindeKgHa: rinde }],
});
const DATA: CompararCamposResponse = {
  campana: '2025/26',
  estado: 'ok',
  disponibles: [
    { campoId: 'a', nombre: 'La Esperanza' },
    { campoId: 'b', nombre: 'El Ombú' },
  ],
  campos: [
    {
      campoId: 'a',
      nombre: 'La Esperanza',
      zona: 'Junín, Buenos Aires',
      cantLotes: 3,
      haTotales: 300,
      lluvia: lluvia(900),
      actividad: act(3200),
    },
    {
      campoId: 'b',
      nombre: 'El Ombú',
      zona: null,
      cantLotes: 1,
      haTotales: null,
      lluvia: lluvia(780),
      actividad: act(4100),
    },
  ],
};

beforeEach(() => apiMock.mockReset());
afterEach(cleanup);

describe('CompararCamposScreen', () => {
  it('muestra los campos lado a lado con lluvia, superficie y rinde', async () => {
    apiMock.mockResolvedValue(DATA);
    renderIntl(<CompararCamposScreen />);
    await waitFor(() => expect(screen.getByTestId('comparar-campos-tabla')).toBeTruthy());
    expect(screen.getByText('900 mm')).toBeTruthy();
    expect(screen.getByText('780 mm')).toBeTruthy();
    expect(screen.getByText('300 ha')).toBeTruthy();
    expect(screen.getByTestId('comparar-campos-actividad').textContent).toContain('4.100 kg/ha');
    expect(apiMock).toHaveBeenCalledWith(
      '/me/comparar-campos',
      expect.objectContaining({ query: { ids: undefined, campana: undefined } }),
    );
  });

  it('al elegir otra campaña vuelve a pedir', async () => {
    apiMock.mockResolvedValue(DATA);
    renderIntl(<CompararCamposScreen />);
    await waitFor(() => expect(screen.getByTestId('comparar-campos-tabla')).toBeTruthy());
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2)); // default + elegidos
    fireEvent.click(screen.getByRole('button', { name: '2024/25' }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith(
        '/me/comparar-campos',
        expect.objectContaining({ query: { ids: 'a,b', campana: '2024/25' } }),
      ),
    );
  });

  it('con un solo campo pide sumar otro', async () => {
    apiMock.mockResolvedValue({
      ...DATA,
      disponibles: [DATA.disponibles[0]],
      campos: [DATA.campos[0]],
    });
    renderIntl(<CompararCamposScreen />);
    await waitFor(() => expect(screen.getByText(/al menos dos campos/)).toBeTruthy());
  });
});
