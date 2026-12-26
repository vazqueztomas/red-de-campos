// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPO_ID, campoFixture, LOTE_ID, renderEs } from '@/features/carga/test-utils';
import { LoteFicha } from './lote-ficha';

const apiMock = vi.fn();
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

const FUENTE = {
  nombre: 'Copernicus Sentinel-2',
  url: 'https://example.test',
  licencia: 'abierta',
  resolucion: '10 m',
};
let NDVI: unknown = {
  estado: 'ok',
  actualizando: false,
  sincronizadoEn: '2026-12-26T12:00:00Z',
  fuente: FUENTE,
  serie: [
    { fecha: '2026-12-05', ndvi: 0.31, validoPct: 100 },
    { fecha: '2026-12-20', ndvi: 0.72, validoPct: 88 },
  ],
};

const cultivo = (campana: string, nombre: string) => ({
  id: `${campana}-${nombre}`,
  loteId: LOTE_ID,
  campana,
  cultivo: nombre,
  fechaSiembra: null,
  fechaCosecha: null,
  rindeKgHa: null,
  createdAt: '',
  updatedAt: '',
});

function respuestas(access: string) {
  apiMock.mockImplementation(async (path: string) => {
    if (path === `/campos/${CAMPO_ID}`) return campoFixture(access);
    if (path === `/lotes/${LOTE_ID}/ficha`) {
      return {
        lote: {
          id: LOTE_ID,
          campoId: CAMPO_ID,
          name: 'La Cañada',
          codigo: '12',
          notas: 'Napa alta',
          superficieHa: 80,
          tipoSuelo: null,
          serieSuelo: null,
          aptitud: null,
        },
        campanaActual: '2025/26',
        cultivos: [
          cultivo('2024/25', 'Maíz'),
          cultivo('2025/26', 'Soja'),
          cultivo('2026/27', 'Trigo'),
        ],
        analisis: [],
      };
    }
    if (path === `/lotes/${LOTE_ID}/ndvi`) return NDVI;
    throw new Error(`inesperado ${path}`);
  });
}

describe('LoteFicha', () => {
  beforeEach(() => {
    apiMock.mockReset();
    NDVI = {
      estado: 'ok',
      actualizando: false,
      sincronizadoEn: '2026-12-26T12:00:00Z',
      fuente: FUENTE,
      serie: [
        { fecha: '2026-12-05', ndvi: 0.31, validoPct: 100 },
        { fecha: '2026-12-20', ndvi: 0.72, validoPct: 88 },
      ],
    };
  });
  afterEach(cleanup);

  it('muestra antecesor, actual y siguiente, y el código del lote', async () => {
    respuestas('responsable');
    renderEs(<LoteFicha campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await waitFor(() => expect(screen.getByTestId('rotacion-tarjetas')).toBeTruthy());
    expect(within(screen.getByTestId('rot-antecesor')).getByText('Maíz')).toBeTruthy();
    expect(within(screen.getByTestId('rot-actual')).getByText('Soja')).toBeTruthy();
    expect(within(screen.getByTestId('rot-siguiente')).getByText('Trigo')).toBeTruthy();
    expect(screen.getByText(/N\.º 12/)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Rotación' }));
    expect(screen.getByText('Guardar cultivo')).toBeTruthy();
  });

  it('el lector ve la ficha pero no los formularios', async () => {
    respuestas('lector');
    renderEs(<LoteFicha campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await waitFor(() => expect(screen.getByTestId('rotacion-tarjetas')).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: 'Rotación' }));
    expect(screen.queryByText('Guardar cultivo')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Ajustes' }));
    expect(screen.getByLabelText('Nombre')).toBeTruthy();
    expect(screen.queryByText('Guardar cambios')).toBeNull();
  });

  it('muestra el último índice verde con su lectura y el gráfico', async () => {
    respuestas('responsable');
    renderEs(<LoteFicha campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await waitFor(() => expect(screen.getByTestId('ndvi-ultimo')).toBeTruthy());
    const ultimo = screen.getByTestId('ndvi-ultimo').textContent ?? '';
    expect(ultimo).toContain('0,72');
    expect(ultimo).toContain('vigor alto');
    expect(ultimo).toContain('88% del lote sin nubes');
    expect(screen.getByTestId('ndvi-grafico')).toBeTruthy();
  });

  it('avisa cuando el lote no tiene contorno', async () => {
    NDVI = {
      estado: 'sin_poligono',
      actualizando: false,
      sincronizadoEn: null,
      fuente: FUENTE,
      serie: [],
    };
    respuestas('lector');
    renderEs(<LoteFicha campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await waitFor(() => expect(screen.getByTestId('ndvi-sin-poligono')).toBeTruthy());
  });

  it('con la fuente apagada no muestra la sección', async () => {
    NDVI = {
      estado: 'apagado',
      actualizando: false,
      sincronizadoEn: null,
      fuente: FUENTE,
      serie: [],
    };
    respuestas('lector');
    renderEs(<LoteFicha campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await waitFor(() => expect(screen.getByTestId('lote-ficha-listo')).toBeTruthy());
    expect(screen.queryByTestId('ndvi')).toBeNull();
  });
});
