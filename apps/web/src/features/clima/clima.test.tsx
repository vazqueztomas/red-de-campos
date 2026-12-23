// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { ApiError } from '@/lib/api';
import { CondicionesPrevias } from './condiciones-previas';
import { HistorialClima } from './historial';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const FUENTE = { nombre: 'NASA POWER', url: 'x', licencia: 'CC BY 4.0', resolucion: '0,5°' };
const periodo = (p: string, extra: object = {}) => ({
  periodo: p,
  desde: `${p}-01`,
  hasta: `${p}-28`,
  lluviaMm: 80,
  lluviaPluviometroMm: 60,
  lluviaEstimadaMm: 90,
  diasPluviometro: 4,
  diasEstimados: 3,
  tmaxProm: 29.1,
  tminProm: 15.2,
  humedadSuperficialProm: 0.41,
  humedadRaicesProm: 0.5,
  ...extra,
});

beforeEach(() => {
  apiMock.mockReset();
});
afterEach(cleanup);

describe('historial de clima', () => {
  it('muestra barras, tabla con la marca de estimado y cambia la agrupación', async () => {
    apiMock.mockResolvedValue({
      fuente: FUENTE,
      estado: 'ok',
      actualizadoHasta: '2026-12-12',
      agrupar: 'mes',
      desde: '2025-12-14',
      hasta: '2026-12-13',
      incluyePluviometros: true,
      serie: [periodo('2026-10'), periodo('2026-11', { diasEstimados: 0 })],
    });
    renderIntl(<HistorialClima campoId="c1" />);
    expect(await screen.findByTestId('clima-chart')).toBeTruthy();
    expect(screen.getAllByTestId('clima-barra')).toHaveLength(2);
    const filas = screen.getAllByTestId('clima-fila');
    // Más nuevo primero; solo octubre tiene días estimados.
    expect(filas[0].textContent).not.toContain('estimado');
    expect(filas[1].textContent).toContain('3 días estimados');
    expect(screen.getByText(/NASA POWER/)).toBeTruthy();
    expect(apiMock.mock.calls[0][0]).toBe('/campos/c1/clima');
    expect(apiMock.mock.calls[0][1].query.agrupar).toBe('mes');

    fireEvent.change(screen.getByTestId('clima-agrupar'), { target: { value: 'semana' } });
    await waitFor(() => expect(apiMock.mock.calls.at(-1)?.[1].query.agrupar).toBe('semana'));
  });

  it('primera vez: avisa que se está trayendo el historial', async () => {
    apiMock.mockResolvedValue({
      fuente: FUENTE,
      estado: 'cargando',
      actualizadoHasta: null,
      agrupar: 'mes',
      desde: 'x',
      hasta: 'x',
      incluyePluviometros: false,
      serie: [],
    });
    renderIntl(<HistorialClima campoId="c1" />);
    expect(await screen.findByText(/Estamos trayendo el historial/)).toBeTruthy();
  });
});

describe('fuente de la lluvia', () => {
  const base = {
    fuente: FUENTE,
    estado: 'ok',
    actualizadoHasta: '2026-12-22',
    agrupar: 'mes',
    desde: '2026-11-01',
    hasta: '2026-12-22',
    incluyePluviometros: false,
    serie: [periodo('2026-11')],
  };
  const inta = {
    nombre: 'INTA SIGA',
    url: 'x',
    licencia: 'datos públicos de INTA',
    resolucion: 'x',
  };

  it('con estaciones: dice cuántas y a qué distancia', async () => {
    apiMock.mockResolvedValue({
      ...base,
      lluvia: {
        origen: 'estaciones',
        estaciones: 3,
        distanciaMinKm: 16,
        distanciaMaxKm: 24,
        fuente: inta,
      },
    });
    renderIntl(<HistorialClima campoId="c1" />);
    expect(await screen.findByText(/3 estaciones de INTA a 16–24 km/)).toBeTruthy();
    expect(screen.queryByText(/quedan lejos/)).toBeNull();
  });

  it('avisa cuando las estaciones quedan lejos', async () => {
    apiMock.mockResolvedValue({
      ...base,
      lluvia: {
        origen: 'estaciones',
        estaciones: 1,
        distanciaMinKm: 70,
        distanciaMaxKm: 70,
        fuente: inta,
      },
    });
    renderIntl(<HistorialClima campoId="c1" />);
    expect(await screen.findByText(/1 estación de INTA a 70 km/)).toBeTruthy();
    expect(screen.getByText(/quedan lejos/)).toBeTruthy();
  });

  it('sin estaciones cercanas: lluvia por satélite CHIRPS', async () => {
    apiMock.mockResolvedValue({
      ...base,
      lluvia: {
        origen: 'satelite',
        estaciones: null,
        distanciaMinKm: null,
        distanciaMaxKm: null,
        fuente: null,
      },
    });
    renderIntl(<HistorialClima campoId="c1" />);
    expect(await screen.findByText(/CHIRPS/)).toBeTruthy();
  });
});

describe('condiciones previas', () => {
  it('ventanas con la normal, última lluvia fuerte y aviso de dato regional', async () => {
    apiMock.mockResolvedValue({
      fuente: FUENTE,
      estado: 'ok',
      fecha: '2026-12-13',
      actualizadoHasta: '2026-12-12',
      incluyePluviometros: false,
      ventanas: [
        { dias: 7, lluviaMm: 27, diasEstimados: 7, lluviaNormalMm: 20 },
        { dias: 30, lluviaMm: 90, diasEstimados: 30, lluviaNormalMm: null },
        { dias: 90, lluviaMm: 250, diasEstimados: 90, lluviaNormalMm: 240 },
      ],
      ultimaLluviaFuerte: '2026-12-10',
      diasDesdeLluviaFuerte: 3,
      tmediaProm30: 22.4,
      humedadSuperficial: { actual: 0.33, hace30Dias: 0.48 },
      humedadRaices: { actual: 0.46, hace30Dias: 0.49 },
    });
    renderIntl(<CondicionesPrevias campoId="c1" />);
    expect((await screen.findByTestId('ventana-7')).textContent).toContain('27 mm');
    expect(screen.getByTestId('ventana-7').textContent).toContain('Normal: 20 mm');
    expect(screen.getByTestId('ventana-30').textContent).toContain('Sin normal');
    expect(screen.getByTestId('lluvia-fuerte').textContent).toContain('hace 3 días');
    expect(screen.getByText('33 % · hace 30 días 48 %')).toBeTruthy();
    expect(screen.getByText(/Dato regional/)).toBeTruthy();
  });

  it('sin conexión: lo dice', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(0, 'network_error', 'sin red'));
    renderIntl(<CondicionesPrevias campoId="c1" />);
    expect(await screen.findByText(/Sin conexión/)).toBeTruthy();
  });
});
