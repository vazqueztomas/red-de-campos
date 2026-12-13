// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { ApiError } from '@/lib/api';
import { SueloReferenciaBloque } from './suelo-referencia';

const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const FUENTE = {
  nombre: 'Cartas de Suelos INTA',
  escala: '1:50.000',
  licencia: 'CC BY 4.0',
  url: 'https://doi.org/10.5281/zenodo.7837681',
};
const unidad = (extra: object = {}) => ({
  simbolo: 'AD2x',
  nombre: 'Arroyo Dulce',
  tipo: 'Consociación',
  capacidadUso: 'IIIe',
  paisaje: 'Pampa ondulada',
  componentes: [
    {
      serie: 'Arroyo Dulce',
      porcentaje: 90,
      fase: null,
      posicion: null,
      taxonomia: 'Argiudol típico',
    },
  ],
  porcentajeZona: null,
  ...extra,
});

beforeEach(() => {
  apiMock.mockReset();
});
afterEach(cleanup);

describe('suelo de referencia', () => {
  it('muestra la unidad del campo con capacidad de uso explicada y la fuente', async () => {
    apiMock.mockResolvedValue({
      fuente: FUENTE,
      alcance: 'campo',
      disponible: true,
      unidades: [unidad()],
    });
    renderIntl(<SueloReferenciaBloque campoId="c1" />);
    expect(await screen.findByText(/Unidad AD2x · Arroyo Dulce/)).toBeTruthy();
    expect(
      screen.getByText(
        /Capacidad de uso: IIIe · Limitaciones moderadas para cultivos \(por erosión\)/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Arroyo Dulce \(90%\) · Argiudol típico/)).toBeTruthy();
    expect(screen.getByText(/no reemplaza un análisis/)).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe(FUENTE.url);
    expect(apiMock.mock.calls[0][0]).toBe('/campos/c1/suelo-referencia');
  });

  it('en la zona muestra el porcentaje de cada unidad', async () => {
    apiMock.mockResolvedValue({
      fuente: FUENTE,
      alcance: 'zona',
      disponible: true,
      unidades: [
        unidad({ porcentajeZona: 72.4 }),
        unidad({ simbolo: 'Co2', porcentajeZona: 27.6 }),
      ],
    });
    renderIntl(<SueloReferenciaBloque campoId="c1" />);
    expect(await screen.findByText('72% de la zona')).toBeTruthy();
    expect(screen.getByText('28% de la zona')).toBeTruthy();
    expect(screen.getByText(/a 3 km del punto aproximado/)).toBeTruthy();
  });

  it('avisa cuando no hay cobertura y cuando no hay conexión', async () => {
    apiMock.mockResolvedValueOnce({
      fuente: FUENTE,
      alcance: 'campo',
      disponible: false,
      unidades: [],
    });
    renderIntl(<SueloReferenciaBloque campoId="c1" />);
    expect(await screen.findByText(/solo provincia de Buenos Aires/)).toBeTruthy();
    cleanup();
    apiMock.mockRejectedValueOnce(new ApiError(0, 'network', 'x'));
    renderIntl(<SueloReferenciaBloque campoId="c2" />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Sin conexión/);
  });
});
