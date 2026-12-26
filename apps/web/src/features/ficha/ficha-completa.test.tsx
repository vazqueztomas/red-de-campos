// @vitest-environment jsdom
import type { Ficha } from '@campos/shared/ficha';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderIntl } from '@/features/acceso/test-utils';
import { ApiError } from '@/lib/api';
import { FichaCompleta } from './ficha-completa';

vi.mock('@/features/suelo-referencia/suelo-referencia', () => ({
  SueloReferenciaBloque: () => <div data-testid="suelo-referencia" />,
}));
vi.mock('@/features/clima/condiciones-previas', () => ({
  CondicionesPrevias: () => <div data-testid="condiciones-previas" />,
}));
vi.mock('@/features/clima/clima-tab', () => ({
  ClimaTab: () => <div data-testid="tab-clima" />,
}));
vi.mock('@/features/comparar/comparar-tab', () => ({
  CompararTab: () => <div data-testid="tab-comparar" />,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
}));
vi.mock('./campo-mapa-lazy', () => ({
  CampoMapaLazy: ({ lotes, nombre }: { lotes: unknown[]; nombre: string }) => (
    <div data-testid="lotes-mapa" data-nombre={nombre}>
      {lotes.length}
    </div>
  ),
}));
vi.mock('@/features/acceso/solicitar-modal', () => ({
  SolicitarModal: ({ extension }: { extension?: boolean }) => (
    <div data-testid="solicitar-modal">{String(extension)}</div>
  ),
}));
const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CAMPO = U(1);
const LOTE = U(2);
const P1 = U(3);
const P2 = U(4);

const meses = (base: number) =>
  Array.from({ length: 12 }, (_, i) => ({
    periodo: `2025-${String(((i + 6) % 12) + 1).padStart(2, '0')}`,
    mmTotal: base + i,
    diasConLluvia: 1,
  }));
const serie = (id: string | null, base: number) => ({
  campana: '2025/26',
  pluviometroId: id,
  total: { mmTotal: base * 12 + 66, diasConLluvia: 12 },
  meses: meses(base),
});

function fichaFx(over: Partial<Ficha> = {}, modoLotes = true): Ficha {
  return {
    generatedAt: '2026-12-13T10:00:00Z',
    campo: {
      id: CAMPO,
      name: 'La Esperanza',
      localidad: 'Pergamino',
      countryCode: 'AR',
      area1: { id: U(10), name: 'Buenos Aires' },
      area2: null,
      location: { lat: -33.9, lng: -60.5 },
      ubicacionAprox: { lat: -33.9, lng: -60.5 },
      superficieHa: 320,
      superficieRango: '100–500',
      fotoKey: null,
      comoLlegar: 'Ruta 8 km 200',
      contactoNombre: null,
      contactoTelefono: null,
      showResponsableName: true,
      hidden: false,
      modoLotes,
      createdBy: U(20),
      createdAt: '2025-01-01T00:00:00Z',
      updatedAt: '2025-01-01T00:00:00Z',
    },
    role: 'responsable',
    expiresAt: null,
    lotes: [
      {
        id: LOTE,
        campoId: CAMPO,
        name: 'Lote Norte',
        codigo: null,
        notas: null,
        superficieHa: 80,
        geom: null,
        punto: null,
        tipoSuelo: null,
        serieSuelo: null,
        aptitud: null,
        isDefault: false,
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
        cultivosActuales: [
          {
            id: U(30),
            loteId: LOTE,
            campana: '2025/26',
            cultivo: 'Soja',
            fechaSiembra: null,
            fechaCosecha: null,
            rindeKgHa: null,
            createdAt: '2025-01-01T00:00:00Z',
            updatedAt: '2025-01-01T00:00:00Z',
          },
        ],
      },
    ],
    ultimoAnalisisPorLote: [
      {
        id: U(40),
        campoId: CAMPO,
        loteId: LOTE,
        fecha: '2026-03-10',
        profundidadDesdeCm: 0,
        profundidadHastaCm: 20,
        laboratorio: null,
        ph: 6.4,
        moPct: 3.1,
        pPpm: 18,
        nNitratosPpm: null,
        otros: {},
        pdfKey: 'k',
        pdfUrl: 'https://files.test/a.pdf',
        createdBy: null,
        createdAt: '2026-03-10T00:00:00Z',
        updatedAt: '2026-03-10T00:00:00Z',
      },
    ],
    pluviometros: [],
    ultimasLluvias: [
      {
        id: U(50),
        campoId: CAMPO,
        pluviometroId: null,
        fecha: '2026-12-01',
        mm: 25,
        nota: 'Tormenta',
        createdBy: null,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
    acumulados: {
      campanaActual: '2025/26',
      campanaAnterior: '2024/25',
      actual: [serie(P1, 10), serie(P2, 20)],
      anterior: [serie(null, 5)],
    },
    ultimasNovedades: [
      {
        id: U(60),
        campoId: CAMPO,
        loteId: null,
        authorId: U(20),
        authorNombre: 'Ana',
        fecha: '2026-12-02',
        texto: 'Se sembró soja',
        fotos: [{ key: 'f', url: 'https://files.test/f.jpg' }],
        createdAt: '2026-12-02T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
      },
    ],
    ...over,
  };
}

beforeEach(() => apiMock.mockReset());
afterEach(cleanup);

async function open(f: Ficha) {
  apiMock.mockResolvedValueOnce(f);
  renderIntl(<FichaCompleta campoId={CAMPO} />);
  return screen.findByTestId('ficha-completa');
}

/** Va a una sección: las principales están en la barra, el resto detrás de "Más". */
function ir(nombre: string) {
  const tab = screen.queryByRole('tab', { name: nombre });
  if (tab) return fireEvent.click(tab);
  fireEvent.click(screen.getByTestId('mas'));
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: new RegExp(nombre) }),
  );
}
const gestionar = () => fireEvent.click(screen.getByTestId('gestionar'));

describe('ficha completa', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
  });

  it('resumen: la tarjeta de lluvia lleva a Lluvias y las filas a Novedades', async () => {
    await open(fichaFx());
    fireEvent.click(screen.getByTestId('resumen-lluvia'));
    expect(screen.getByRole('tab', { name: 'Lluvias' }).getAttribute('aria-selected')).toBe('true');
    ir('Resumen');
    fireEvent.click(screen.getByRole('button', { name: /Novedades recientes/ }));
    expect(screen.getByTestId('mas').textContent).toBe('Novedades');
  });

  it('responsable: rol, botones de gestión y pestañas', async () => {
    await open(fichaFx());
    expect(screen.getByTestId('rol').textContent).toBe('Responsable');
    gestionar();
    expect(screen.getByRole('link', { name: 'Editar campo' }).getAttribute('href')).toBe(
      `/campos/${CAMPO}/editar`,
    );
    expect(screen.getByRole('link', { name: 'Accesos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Informe' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Invitar/ })).toBeTruthy();
    expect(screen.getByTestId('ver-pronostico')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Resumen',
      'Lluvias',
      'Lotes',
      'Labores',
    ]);
    fireEvent.click(screen.getByTestId('mas'));
    expect(
      within(screen.getByRole('dialog'))
        .getAllByRole('button')
        .map((b) => b.textContent?.replace('›', '')),
    ).toEqual(['Clima', 'Comparar', 'Stock', 'Suelo', 'Novedades']);
    expect(apiMock.mock.calls[0]?.[0]).toBe(`/campos/${CAMPO}/ficha`);
  });

  it('lector: sin gestión ni "Cargar lluvia", pero sí "Nueva novedad"', async () => {
    await open(fichaFx({ role: 'lector' }));
    gestionar();
    expect(screen.queryByRole('link', { name: 'Editar campo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Accesos' })).toBeNull();
    expect(screen.getByTestId('ver-pronostico')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    ir('Lluvias');
    expect(screen.queryByRole('link', { name: 'Cargar lluvia' })).toBeNull();
    ir('Novedades');
    expect(screen.getByRole('link', { name: 'Nueva novedad' }).getAttribute('href')).toBe(
      `/campos/${CAMPO}/novedades/nueva`,
    );
  });

  it('editor: ve "Cargar lluvia" sin botones de gestión', async () => {
    await open(fichaFx({ role: 'editor' }));
    expect(screen.queryByRole('link', { name: 'Editar campo' })).toBeNull();
    ir('Lluvias');
    expect(screen.getByRole('link', { name: 'Cargar lluvia' }).getAttribute('href')).toBe(
      `/campos/${CAMPO}/lluvias/nueva`,
    );
  });

  it('modo simple oculta la pestaña Lotes y la columna de lote', async () => {
    await open(fichaFx({}, false));
    expect(screen.queryByRole('tab', { name: 'Lotes' })).toBeNull();
    ir('Suelo');
    expect(screen.queryByRole('columnheader', { name: 'Lote' })).toBeNull();
  });

  it('modo lotes: la pestaña Lotes muestra mapa y cultivo actual', async () => {
    await open(fichaFx());
    ir('Lotes');
    expect(screen.getByTestId('lotes-mapa')).toBeTruthy();
    expect(screen.getByText(/Cultivo actual: Soja/)).toBeTruthy();
  });

  it('gráfico: 12 barras por serie, texto alternativo con totales y selector de campaña', async () => {
    await open(fichaFx());
    ir('Lluvias');
    expect(screen.getAllByTestId('lluvia-barra')).toHaveLength(24);
    const img = screen.getByRole('img');
    expect(img.getAttribute('aria-label')).toContain('Pluviómetro 1: 186 mm');
    expect(img.getAttribute('aria-label')).toContain('Pluviómetro 2: 306 mm');
    fireEvent.change(screen.getByLabelText('Campaña'), { target: { value: 'anterior' } });
    expect(screen.getAllByTestId('lluvia-barra')).toHaveLength(12);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Campo (sin pluviómetro)');
    expect(screen.getByText('Tormenta')).toBeTruthy();
  });

  it('suelo: último análisis con link al PDF firmado', async () => {
    await open(fichaFx());
    ir('Suelo');
    const link = screen.getByRole('link', { name: 'Ver PDF' });
    expect(link.getAttribute('href')).toBe('https://files.test/a.pdf');
    expect(screen.getByText('Lote Norte')).toBeTruthy();
  });

  it('suelo: buscador por lote muestra todo el historial de análisis', async () => {
    const base = fichaFx();
    const lote = base.lotes[0]!;
    const ultimo = base.ultimoAnalisisPorLote[0]!;
    await open({
      ...base,
      lotes: [lote, { ...lote, id: U(900), name: 'Lote Sur', codigo: 'S-2' }],
    });
    ir('Suelo');
    apiMock.mockResolvedValueOnce({
      analisis: [
        { ...ultimo, loteId: lote.id, fecha: '2026-05-01' },
        { ...ultimo, id: U(901), loteId: lote.id, fecha: '2024-05-01', ph: 7.7 },
      ],
    });
    fireEvent.change(screen.getByPlaceholderText('Nombre o código del lote'), {
      target: { value: 'norte' },
    });
    await screen.findByTestId('suelo-lote');
    expect(apiMock.mock.calls[1]?.[0]).toBe(`/campos/${CAMPO}/analisis-suelo`);
    expect(screen.getByText('7.7')).toBeTruthy();
    expect(screen.queryByText('Lote Sur')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Nombre o código del lote'), {
      target: { value: 's-2' },
    });
    expect(await screen.findByText('Este lote todavía no tiene análisis.')).toBeTruthy();
  });

  it('vencimiento: "vence en N días" y, si ≤7 días, permite pedir extensión', async () => {
    const en3 = new Date(Date.now() + 3 * 24 * 3600 * 1000 - 60_000).toISOString();
    await open(fichaFx({ role: 'lector', expiresAt: en3 }));
    expect(screen.getByTestId('vencimiento').textContent).toContain('vence en 3 días');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir extensión' }));
    expect(screen.getByTestId('solicitar-modal').textContent).toBe('true');
  });

  it('vencimiento lejano: sin botón de extensión', async () => {
    const en30 = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    await open(fichaFx({ role: 'lector', expiresAt: en30 }));
    expect(screen.getByTestId('vencimiento')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pedir extensión' })).toBeNull();
  });

  it('novedades: feed con foto y paginación por cursor', async () => {
    const base = fichaFx();
    const first = base.ultimasNovedades[0]!;
    const veinte = Array.from({ length: 20 }, (_, i) => ({ ...first, id: U(100 + i) }));
    await open({ ...base, ultimasNovedades: veinte });
    ir('Novedades');
    expect(screen.getAllByTestId('novedad')).toHaveLength(20);
    expect(screen.getAllByRole('img')[0]?.getAttribute('src')).toBe('https://files.test/f.jpg');
    // Sin cursor llega la primera página (ya conocida) y luego la siguiente.
    apiMock.mockResolvedValueOnce({ novedades: veinte, nextCursor: 'c1' }).mockResolvedValueOnce({
      novedades: [{ ...first, id: U(200), texto: 'Más vieja' }],
      nextCursor: null,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ver más' }));
    await screen.findByText('Más vieja');
    expect(apiMock.mock.calls[2]?.[1]).toEqual({ query: { cursor: 'c1' } });
    expect(screen.queryByRole('button', { name: 'Ver más' })).toBeNull();
  });

  it('editor: accesos para agregar lotes, cultivos, análisis de suelo y pluviómetros', async () => {
    await open(fichaFx({ role: 'editor' }));
    ir('Lotes');
    expect(screen.getByRole('link', { name: 'Agregar un lote' }).getAttribute('href')).toBe(
      `/campos/${CAMPO}/lotes/nuevo`,
    );
    expect(
      screen.getByRole('link', { name: 'Cargar cultivo en Lote Norte' }).getAttribute('href'),
    ).toBe(`/campos/${CAMPO}/lotes/${LOTE}/cultivos/nuevo`);
    ir('Suelo');
    expect(
      screen.getByRole('link', { name: 'Cargar análisis de suelo' }).getAttribute('href'),
    ).toBe(`/campos/${CAMPO}/suelo/nuevo`);
    ir('Lluvias');
    expect(screen.getByRole('link', { name: 'Mis pluviómetros' }).getAttribute('href')).toBe(
      `/campos/${CAMPO}/pluviometros`,
    );
  });

  it('suelo vacío: igual se puede cargar el primer análisis', async () => {
    await open(fichaFx({ ultimoAnalisisPorLote: [] }));
    ir('Suelo');
    expect(screen.getByText('Todavía no hay análisis de suelo.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Cargar análisis de suelo' })).toBeTruthy();
  });

  it('lector: no ve accesos de carga de lotes ni de suelo', async () => {
    await open(fichaFx({ role: 'lector' }));
    ir('Lotes');
    expect(screen.queryByRole('link', { name: 'Agregar un lote' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Cargar cultivo/ })).toBeNull();
    ir('Suelo');
    expect(screen.queryByRole('link', { name: 'Cargar análisis de suelo' })).toBeNull();
  });

  it('modo simple: el responsable puede dividir el campo en lotes; el editor no', async () => {
    await open(fichaFx({}, false));
    expect(
      screen.getByRole('link', { name: 'Dividir el campo en lotes' }).getAttribute('href'),
    ).toBe(`/campos/${CAMPO}/lotes/nuevo`);
    cleanup();
    await open(fichaFx({ role: 'editor' }, false));
    expect(screen.queryByRole('link', { name: 'Dividir el campo en lotes' })).toBeNull();
  });

  it('403: mensaje de sin acceso con link a la ficha pública', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(403, 'forbidden', 'x'));
    renderIntl(<FichaCompleta campoId={CAMPO} />);
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'No tenés acceso vigente a este campo.',
    );
    expect(screen.getByRole('link', { name: 'Ver la ficha pública' })).toBeTruthy();
  });

  it('404: campo no encontrado', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(404, 'not_found', 'x'));
    renderIntl(<FichaCompleta campoId={CAMPO} />);
    await waitFor(() =>
      expect(
        within(screen.getByRole('alert')).getByText('No encontramos este campo.'),
      ).toBeTruthy(),
    );
  });
});
