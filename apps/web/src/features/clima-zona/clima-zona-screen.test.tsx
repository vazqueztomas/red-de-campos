// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE, messages } from '@/i18n/messages';
import { ClimaZonaScreen } from './clima-zona-screen';
import { COLORES, colorDe } from './escala';

const apiMock = vi.fn();
vi.mock('@/lib/api', () => ({ api: (...a: unknown[]) => apiMock(...a) }));
let onPick: (p: { lat: number; lng: number }) => void = () => {};
vi.mock('./zona-map', () => ({
  ZonaMap: (props: { onPick: typeof onPick }) => {
    onPick = props.onPick;
    return <div data-testid="mapa-mock" />;
  },
}));

const zonas = (periodo = '7d') => ({
  periodo,
  desde: '2026-12-07',
  hasta: '2026-12-13',
  minCampos: 3,
  celdas: [{ bbox: [-60.75, -34, -60.5, -33.75], mm: 20, campos: 4, fuente: 'campos' }],
  fuenteEstimada: {
    nombre: 'NASA POWER',
    url: 'https://power.larc.nasa.gov/',
    licencia: 'CC BY 4.0',
  },
});
const pronostico = (extra: object = {}) => ({
  lugar: { tipo: 'punto', nombre: null, lat: -33.9, lng: -60.5, aproximado: false },
  dias: [
    { fecha: '2026-12-13', mm: 5 },
    { fecha: '2026-12-14', mm: 12.5 },
  ],
  mm3d: 17.5,
  mm7d: 20,
  fuente: { nombre: 'MET Noruega', url: 'https://api.met.no/', licencia: 'CC BY 4.0' },
  ...extra,
});

async function setup(campoId?: string, pron: object | Error = pronostico()) {
  apiMock.mockImplementation(async (path: string, opts?: { query?: Record<string, unknown> }) => {
    if (path === '/lluvias/zonas') return zonas(String(opts?.query?.periodo));
    if (path === '/me/recorrido/campos')
      return { dias: 5, items: [{ id: 'c1', name: 'La Esperanza' }] };
    if (path === '/pronostico') {
      if (pron instanceof Error) throw pron;
      return pron;
    }
    throw new Error(`ruta inesperada ${path}`);
  });
  render(
    <NextIntlClientProvider locale={LOCALE} messages={messages}>
      <ClimaZonaScreen campoId={campoId} />
    </NextIntlClientProvider>,
  );
  await act(async () => {});
}

beforeEach(() => {
  apiMock.mockReset();
});
afterEach(cleanup);

describe('ClimaZonaScreen', () => {
  it('pide las zonas del período y vuelve a pedirlas al cambiarlo', async () => {
    await setup();
    expect(apiMock).toHaveBeenCalledWith('/lluvias/zonas', { query: { periodo: '7d' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '30 días' })));
    expect(apiMock).toHaveBeenCalledWith('/lluvias/zonas', { query: { periodo: '30d' } });
  });

  it('sin lugar elegido invita a elegir uno', async () => {
    await setup();
    expect(screen.getByTestId('pronostico').textContent).toContain('Elegí un campo');
    expect(apiMock).not.toHaveBeenCalledWith('/pronostico', expect.anything());
  });

  it('al tocar el mapa muestra el pronóstico del punto con su fuente', async () => {
    await setup();
    await act(async () => onPick({ lat: -33.91, lng: -60.51 }));
    expect(apiMock).toHaveBeenCalledWith('/pronostico', { query: { lat: -33.91, lng: -60.51 } });
    expect(screen.getByTestId('mm3d').textContent).toBe('17,5 mm');
    expect(screen.getByTestId('dias').children).toHaveLength(2);
    expect(screen.getByText(/MET Noruega \(CC BY 4.0\)/)).toBeTruthy();
    expect(screen.getByText(/NASA POWER \(CC BY 4.0\)/)).toBeTruthy();
  });

  it('con ?campo= pide el pronóstico de ese campo y avisa si es aproximado', async () => {
    await setup(
      'abc',
      pronostico({
        lugar: { tipo: 'campo', nombre: 'Ajeno', lat: -33.9, lng: -60.5, aproximado: true },
      }),
    );
    expect(apiMock).toHaveBeenCalledWith('/pronostico', { query: { campoId: 'abc' } });
    expect(screen.getByText('Campo Ajeno')).toBeTruthy();
    expect(screen.getByText(/Zona aproximada/)).toBeTruthy();
  });

  it('elegir uno de mis campos pide su pronóstico', async () => {
    await setup();
    await act(async () =>
      fireEvent.change(screen.getByLabelText('Mi campo'), { target: { value: 'c1' } }),
    );
    expect(apiMock).toHaveBeenCalledWith('/pronostico', { query: { campoId: 'c1' } });
  });

  it('avisa si el pronóstico falla o no hay proveedor', async () => {
    await setup('abc', new Error('x'));
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar el pronóstico');
    cleanup();
    await setup('abc', pronostico({ dias: [], mm3d: null, mm7d: null, fuente: null }));
    expect(screen.getByText(/no hay pronóstico/)).toBeTruthy();
  });
});

describe('escala', () => {
  it('asigna un color por tramo', () => {
    expect(colorDe(0, '7d')).toBe(COLORES[0]);
    expect(colorDe(30, '7d')).toBe(COLORES[3]);
    expect(colorDe(500, '7d')).toBe(COLORES[4]);
    expect(colorDe(200, 'campana')).toBe(COLORES[1]);
  });
});
