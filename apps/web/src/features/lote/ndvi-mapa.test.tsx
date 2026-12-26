// @vitest-environment jsdom
import { NDVI_COLORES, NDVI_FUENTE, type NdviMapaOut } from '@campos/shared/ndvi';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEs } from '@/features/carga/test-utils';
import { colorExpresion, gradienteLeyenda, MapaIndiceVerde } from './ndvi-mapa';

const apiMock = vi.fn();
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (...a: unknown[]) => apiMock(...a) };
});
vi.mock('@/components/map', () => ({ Mapa: () => <div data-testid="mapa-falso" /> }));

const celda = (ndvi: number) => ({
  type: 'Feature' as const,
  properties: { ndvi },
  geometry: {
    type: 'Polygon' as const,
    coordinates: [
      [
        [-60.57, -33.89],
        [-60.5699, -33.89],
        [-60.5699, -33.8901],
        [-60.57, -33.8901],
        [-60.57, -33.89],
      ],
    ],
  },
});

const mapa = (fecha: string, extra: Partial<NdviMapaOut> = {}): NdviMapaOut => ({
  estado: 'ok',
  fecha,
  fechas: ['2026-12-20', '2026-12-05'],
  ndvi: 0.55,
  validoPct: 90,
  ladoM: 10,
  distribucion: { suelo: 10, bajo: 20.5, medio: 39.5, alto: 30 },
  celdas: { type: 'FeatureCollection', features: [celda(0.3), celda(0.7)] },
  fuente: NDVI_FUENTE,
  ...extra,
});

describe('MapaIndiceVerde', () => {
  beforeEach(() => apiMock.mockReset());
  afterEach(cleanup);

  it('muestra el mapa, la leyenda y cuánto del lote está en cada nivel', async () => {
    apiMock.mockResolvedValue(mapa('2026-12-20'));
    renderEs(<MapaIndiceVerde loteId="l1" />);
    await waitFor(() => expect(screen.getByTestId('mapa-falso')).toBeTruthy());
    expect(screen.getByTestId('ndvi-leyenda')).toBeTruthy();
    const dist = screen.getByTestId('ndvi-distribucion').textContent ?? '';
    expect(dist).toContain('20,5%');
    expect(dist).toContain('vigor alto');
    expect(apiMock).toHaveBeenCalledWith('/lotes/l1/ndvi/mapa');
  });

  it('al elegir otra imagen vuelve a pedir esa fecha', async () => {
    apiMock.mockImplementation(async (path: string) =>
      mapa(String(path).includes('2026-12-05') ? '2026-12-05' : '2026-12-20'),
    );
    renderEs(<MapaIndiceVerde loteId="l1" />);
    const sel = await screen.findByTestId('ndvi-mapa-fecha');
    fireEvent.change(sel, { target: { value: '2026-12-05' } });
    await waitFor(() =>
      expect(apiMock).toHaveBeenCalledWith('/lotes/l1/ndvi/mapa?fecha=2026-12-05'),
    );
  });

  it('no muestra nada si falla o no hay celdas', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (String(path).includes('/ndvi/mapa')) throw new Error('x');
      return {};
    });
    const { container } = renderEs(<MapaIndiceVerde loteId="l1" />);
    await waitFor(() => expect(apiMock).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="ndvi-mapa"]')).toBeNull();
  });

  it('la escala de color del mapa y de la leyenda es la misma', () => {
    expect(colorExpresion().slice(3)).toEqual(NDVI_COLORES.flat());
    expect(gradienteLeyenda()).toContain(NDVI_COLORES[0]![1]);
  });
});
