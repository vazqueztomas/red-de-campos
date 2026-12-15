// @vitest-environment jsdom
import type { Labor, LaboresResponse } from '@campos/shared/labores';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { LaboresTab } from './labores-tab';
import { laboresPorDia, mesSiguiente, semanasDelMes } from './util';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));
vi.mock('@/lib/offline/labores', () => ({
  enqueueLabor: vi.fn(async () => ({})),
  descartarLabor: vi.fn(),
  guardarCacheLabores: vi.fn(async () => {}),
  leerCacheLabores: vi.fn(async () => undefined),
}));
vi.mock('./use-labores-pendientes', () => ({ useLaboresPendientes: () => [] }));
vi.mock('@/features/outbox/flush-all', () => ({ flushTodo: vi.fn(async () => {}) }));

const labor = (over: Partial<Labor>): Labor => ({
  id: crypto.randomUUID(),
  campoId: 'c1',
  loteId: 'l1',
  loteNombre: 'Lote Norte',
  campana: '2026/27',
  tipo: 'siembra',
  estado: 'hecha',
  fecha: '2026-10-05',
  fechaFin: null,
  cultivo: 'Soja',
  nota: '',
  detalle: { variedad: 'DM 46i' },
  createdAt: '2026-10-05T10:00:00.000Z',
  ...over,
});
const DATA: LaboresResponse = {
  campanaActual: '2026/27',
  campanas: ['2026/27'],
  labores: [
    labor({}),
    labor({ tipo: 'aplicacion', estado: 'planificada', fecha: '2026-12-16', detalle: {} }),
  ],
};
const lotes = [{ id: 'l1', name: 'Lote Norte' }];

beforeEach(() => apiMock.mockReset());
afterEach(cleanup);

describe('util del calendario', () => {
  it('arma el mes en semanas de lunes a domingo', () => {
    const semanas = semanasDelMes(2026, 12);
    expect(semanas.every((s) => s.length === 7)).toBe(true);
    expect(semanas[0]?.[1]).toBe('2026-12-01'); // martes
    expect(semanas.flat().filter(Boolean)).toHaveLength(31);
  });
  it('mesSiguiente cruza el año', () => {
    expect(mesSiguiente({ y: 2026, m: 12 }, 1)).toEqual({ y: 2027, m: 1 });
    expect(mesSiguiente({ y: 2026, m: 1 }, -1)).toEqual({ y: 2025, m: 12 });
  });
  it('una labor con fecha fin aparece en cada día del rango', () => {
    const m = laboresPorDia([labor({ fecha: '2026-10-05', fechaFin: '2026-10-07' })]);
    expect([...m.keys()]).toEqual(['2026-10-05', '2026-10-06', '2026-10-07']);
  });
});

describe('LaboresTab', () => {
  it('lista las labores y deja marcar como hecha a quien escribe', async () => {
    apiMock.mockResolvedValue(DATA);
    renderIntl(<LaboresTab campoId="c1" lotes={lotes} puedeEscribir />);
    await waitFor(() => expect(screen.getAllByTestId('labor-item')).toHaveLength(2));
    expect(screen.getByText(/Variedad: DM 46i/)).toBeTruthy();
    expect(screen.getAllByTestId('labor-hecha')).toHaveLength(1);
    expect(screen.getByTestId('labor-nueva')).toBeTruthy();
  });

  it('el lector solo mira: sin botón de nueva labor ni de marcar', async () => {
    apiMock.mockResolvedValue(DATA);
    renderIntl(<LaboresTab campoId="c1" lotes={lotes} puedeEscribir={false} />);
    await waitFor(() => expect(screen.getAllByTestId('labor-item')).toHaveLength(2));
    expect(screen.queryByTestId('labor-nueva')).toBeNull();
    expect(screen.queryByTestId('labor-hecha')).toBeNull();
  });

  it('cambia a la vista de calendario', async () => {
    apiMock.mockResolvedValue(DATA);
    renderIntl(<LaboresTab campoId="c1" lotes={lotes} puedeEscribir={false} />);
    await waitFor(() => screen.getAllByTestId('labor-item'));
    fireEvent.click(screen.getByRole('button', { name: 'Calendario' }));
    expect(screen.getByTestId('labores-calendario')).toBeTruthy();
  });
});
