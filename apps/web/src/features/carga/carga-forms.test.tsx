// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { CultivoNuevo } from './cultivo-form';
import { LluviaNueva } from './lluvia-form';
import { LoteNuevo } from './lote-form';
import { NovedadNueva } from './novedad-form';
import { PluviometrosScreen } from './pluviometros-screen';
import { SueloNuevo } from './suelo-form';
import { CAMPO_ID, campoFixture, LOTE_ID, PLUVIO_ID, renderEs } from './test-utils';

const apiMock = vi.fn();
const uploadMock = vi.fn();
const compressMock = vi.fn();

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
vi.mock('./uploads', async () => {
  const actual = await vi.importActual<typeof import('./uploads')>('./uploads');
  return { ...actual, uploadFile: (...a: unknown[]) => uploadMock(...a) };
});
vi.mock('./image-compress', () => ({
  compressImage: (...a: unknown[]) => compressMock(...a),
  fitWithin: vi.fn(),
  MAX_FOTO_PX: 1600,
}));
vi.mock('./lote-mapa-lazy', () => ({
  LoteMapaLazy: (p: {
    onPolygon: (g: unknown) => void;
    onPunto: (g: unknown) => void;
    modo: string;
  }) => (
    <div data-testid="lote-mapa" data-modo={p.modo}>
      <button
        type="button"
        onClick={() =>
          p.onPolygon({
            type: 'Polygon',
            coordinates: [
              [
                [-60, -33],
                [-59.99, -33],
                [-59.99, -32.99],
                [-60, -32.99],
                [-60, -33],
              ],
            ],
          })
        }
      >
        simular-poligono
      </button>
      <button
        type="button"
        onClick={() => p.onPunto({ type: 'Point', coordinates: [-60.1, -33.1] })}
      >
        simular-punto
      </button>
    </div>
  ),
}));

type Route = (path: string, opts?: { method?: string; body?: unknown; query?: unknown }) => unknown;
let routes: Route;
const err = (status: number, code: string, message = code) => new ApiError(status, code, message);

beforeEach(() => {
  apiMock.mockReset();
  uploadMock.mockReset();
  compressMock.mockReset();
  apiMock.mockImplementation(async (path: string, opts?: never) => {
    const r = routes(path, opts);
    if (r instanceof Error) throw r;
    return r;
  });
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const calls = (method: string, pathPart: string) =>
  apiMock.mock.calls.filter(
    (c) => (c[1]?.method ?? 'GET') === method && String(c[0]).includes(pathPart),
  );

describe('permisos', () => {
  it('el lector no ve el formulario de lluvia pero sí el de novedad', async () => {
    routes = (p) => {
      if (p === `/campos/${CAMPO_ID}`) return campoFixture('lector');
      return { lotes: [] };
    };
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    expect(await screen.findByTestId('lluvia-nueva-prohibido')).toBeTruthy();
    cleanup();
    renderEs(<NovedadNueva campoId={CAMPO_ID} />);
    expect(await screen.findByTestId('novedad-nueva')).toBeTruthy();
    // El lector no pide lotes (no tiene lectura completa).
    expect(calls('GET', '/lotes')).toHaveLength(0);
  });

  it('el editor puede cargar lluvias', async () => {
    routes = (p) => (p === `/campos/${CAMPO_ID}` ? campoFixture('editor') : { pluviometros: [] });
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    expect(await screen.findByTestId('lluvia-nueva')).toBeTruthy();
  });
});

describe('lluvia', () => {
  const EXISTENTE = '55555555-5555-4555-8555-555555555555';

  function setup(putResponses: unknown[]) {
    const puts = [...putResponses];
    routes = (p, o) => {
      if (p === `/campos/${CAMPO_ID}`) return campoFixture('responsable');
      if (p.endsWith('/pluviometros')) {
        return {
          pluviometros: [{ id: PLUVIO_ID, campoId: CAMPO_ID, name: 'Norte', location: null }],
        };
      }
      if (o?.method === 'PUT') return puts.shift();
      if (p.endsWith('/lluvias')) {
        return { lluvias: [{ id: EXISTENTE, fecha: '2026-03-05', mm: 10, pluviometroId: null }] };
      }
      return {};
    };
  }

  it('guarda con un PUT al id generado por el cliente (fecha de hoy por defecto)', async () => {
    setup([{ id: 'x', fecha: 'hoy', mm: 12.5, pluviometroId: null }]);
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('lluvia-nueva');
    fireEvent.change(screen.getByLabelText(/Milímetros/), { target: { value: '12,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lluvia' }));
    await screen.findByTestId('lluvia-guardada');

    const [put] = calls('PUT', '/lluvias/');
    expect(String(put![0])).toMatch(
      new RegExp(`/campos/${CAMPO_ID}/lluvias/[0-9a-f]{8}-[0-9a-f-]{27}$`),
    );
    expect(put![1].body).toMatchObject({ mm: 12.5, pluviometroId: null });
    expect(put![1].body.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('valida los mm antes de enviar', async () => {
    setup([]);
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('lluvia-nueva');
    fireEvent.change(screen.getByLabelText(/Milímetros/), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lluvia' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/entre 0 y 500/);
    expect(calls('PUT', '/lluvias/')).toHaveLength(0);
  });

  it('409 duplicada: ofrece reemplazar y reenvía el PUT con el id de la existente', async () => {
    setup([
      err(409, 'lluvia_duplicada_fecha'),
      { id: EXISTENTE, fecha: '2026-03-05', mm: 5, pluviometroId: null },
    ]);
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('lluvia-nueva');
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-03-05' } });
    fireEvent.change(screen.getByLabelText(/Milímetros/), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lluvia' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toMatch(/10 mm/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reemplazar' }));
    await screen.findByTestId('lluvia-guardada');

    const puts = calls('PUT', '/lluvias/');
    expect(puts).toHaveLength(2);
    expect(String(puts[0]![0])).not.toContain(EXISTENTE);
    expect(String(puts[1]![0])).toContain(`/lluvias/${EXISTENTE}`);
    expect(puts[1]![1].body).toMatchObject({ fecha: '2026-03-05', mm: 5 });
  });

  it('409 duplicada: cancelar no envía nada más', async () => {
    setup([err(409, 'lluvia_duplicada_fecha')]);
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('lluvia-nueva');
    fireEvent.change(screen.getByLabelText(/Milímetros/), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lluvia' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls('PUT', '/lluvias/')).toHaveLength(1);
  });

  it('muestra los errores de la API en español', async () => {
    setup([err(400, 'invalid_pluviometro', 'English message')]);
    renderEs(<LluviaNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('lluvia-nueva');
    fireEvent.change(screen.getByLabelText(/Milímetros/), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lluvia' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'El pluviómetro no pertenece a este campo.',
    );
  });
});

describe('pluviómetros', () => {
  it('lista, agrega y borra moviendo las lluvias cuando hay', async () => {
    const lista = [
      { id: PLUVIO_ID, campoId: CAMPO_ID, name: 'Norte', location: { lat: -33, lng: -60 } },
    ];
    let borrados = 0;
    routes = (p, o) => {
      if (p === `/campos/${CAMPO_ID}`) return campoFixture('responsable');
      if (o?.method === 'POST') return {};
      if (o?.method === 'DELETE') {
        borrados++;
        return (o as { query?: unknown }).query ? undefined : err(409, 'pluviometro_con_lluvias');
      }
      return { pluviometros: lista };
    };
    renderEs(<PluviometrosScreen campoId={CAMPO_ID} />);
    expect(await screen.findByText('Norte')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Sur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar pluviómetro' }));
    await waitFor(() => expect(calls('POST', '/pluviometros')).toHaveLength(1));
    expect(calls('POST', '/pluviometros')[0]![1].body).toEqual({ name: 'Sur', location: null });

    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mover y borrar' }));
    await waitFor(() => expect(borrados).toBe(2));
    expect(calls('DELETE', '/pluviometros/')[1]![1].query).toEqual({ moverA: 'campo' });
  });

  it('valida las coordenadas', async () => {
    routes = (p) => (p === `/campos/${CAMPO_ID}` ? campoFixture('editor') : { pluviometros: [] });
    renderEs(<PluviometrosScreen campoId={CAMPO_ID} />);
    await screen.findByText(/Todavía no cargaste/);
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Sur' } });
    fireEvent.change(screen.getByLabelText(/Latitud/), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText(/Longitud/), { target: { value: '-60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar pluviómetro' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/latitud y la longitud/);
  });
});

describe('lote', () => {
  it('en modo simple ofrece activar el modo lotes (solo responsable)', async () => {
    routes = (p, o) => {
      if (p === `/campos/${CAMPO_ID}` && o?.method === 'PATCH') return {};
      if (p === `/campos/${CAMPO_ID}`) return campoFixture('responsable', { modoLotes: false });
      return {};
    };
    renderEs(<LoteNuevo campoId={CAMPO_ID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Activar modo lotes' }));
    await screen.findByLabelText('Nombre del lote');
    expect(calls('PATCH', `/campos/${CAMPO_ID}`)[0]![1].body).toEqual({ modoLotes: true });
  });

  it('el editor no puede activar el modo lotes', async () => {
    routes = () => campoFixture('editor', { modoLotes: false });
    renderEs(<LoteNuevo campoId={CAMPO_ID} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Solo el responsable/);
  });

  it('crea un lote con el polígono dibujado y sugiere la superficie', async () => {
    routes = (p, o) =>
      o?.method === 'POST'
        ? { id: LOTE_ID, name: 'Norte' }
        : p === `/campos/${CAMPO_ID}`
          ? campoFixture('responsable')
          : {};
    renderEs(<LoteNuevo campoId={CAMPO_ID} />);
    await screen.findByTestId('lote-mapa');
    fireEvent.change(screen.getByLabelText('Nombre del lote'), { target: { value: 'Norte' } });
    // Sin polígono no deja guardar.
    fireEvent.click(screen.getByRole('button', { name: 'Crear lote' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Dibujá el polígono/);

    fireEvent.click(screen.getByRole('button', { name: 'simular-poligono' }));
    expect(screen.getByText(/Superficie calculada/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Usar esa superficie' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear lote' }));
    await screen.findByTestId('lote-creado');

    const body = calls('POST', '/lotes')[0]![1].body;
    expect(body.name).toBe('Norte');
    expect(body.geom.type).toBe('Polygon');
    expect(body.superficieHa).toBeGreaterThan(0);
    expect(body.punto).toBeUndefined();
    expect(screen.getByRole('link', { name: 'Agregar un cultivo' }).getAttribute('href')).toBe(
      `/campos/${CAMPO_ID}/lotes/${LOTE_ID}/cultivos/nuevo`,
    );
  });

  it('crea un lote con un punto y muestra invalid_geometry en español', async () => {
    let n = 0;
    routes = (p, o) => {
      if (o?.method === 'POST')
        return n++ === 0 ? err(400, 'invalid_geometry', 'bad') : { id: LOTE_ID, name: 'P' };
      return p === `/campos/${CAMPO_ID}` ? campoFixture('responsable') : {};
    };
    renderEs(<LoteNuevo campoId={CAMPO_ID} />);
    await screen.findByTestId('lote-mapa');
    fireEvent.change(screen.getByLabelText('Nombre del lote'), { target: { value: 'P' } });
    fireEvent.click(screen.getByLabelText('Marcar un punto'));
    fireEvent.click(screen.getByRole('button', { name: 'simular-punto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear lote' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/polígono no es válido/);
    fireEvent.click(screen.getByRole('button', { name: 'Crear lote' }));
    await screen.findByTestId('lote-creado');
    expect(calls('POST', '/lotes')[1]![1].body.punto).toEqual({
      type: 'Point',
      coordinates: [-60.1, -33.1],
    });
  });
});

describe('cultivo', () => {
  beforeEach(() => {
    routes = (_p, o) => {
      if (o?.method === 'POST') return {};
      return campoFixture('responsable');
    };
  });

  it('guarda el cultivo en el lote', async () => {
    renderEs(<CultivoNuevo campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await screen.findByTestId('cultivo-nuevo');
    fireEvent.change(screen.getByLabelText(/^Campaña/), { target: { value: '2025/26' } });
    fireEvent.change(screen.getByLabelText('Cultivo'), { target: { value: 'Soja' } });
    fireEvent.change(screen.getByLabelText(/siembra/), { target: { value: '2025-11-10' } });
    fireEvent.change(screen.getByLabelText(/cosecha/), { target: { value: '2026-04-20' } });
    fireEvent.change(screen.getByLabelText(/Rinde/), { target: { value: '3200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cultivo' }));
    await screen.findByTestId('cultivo-guardado');
    const [post] = calls('POST', `/lotes/${LOTE_ID}/cultivos`);
    expect(post![1].body).toEqual({
      campana: '2025/26',
      cultivo: 'Soja',
      fechaSiembra: '2025-11-10',
      fechaCosecha: '2026-04-20',
      rindeKgHa: 3200,
    });
  });

  it('rechaza cosecha anterior a la siembra', async () => {
    renderEs(<CultivoNuevo campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await screen.findByTestId('cultivo-nuevo');
    fireEvent.change(screen.getByLabelText('Cultivo'), { target: { value: 'Soja' } });
    fireEvent.change(screen.getByLabelText(/siembra/), { target: { value: '2026-04-20' } });
    fireEvent.change(screen.getByLabelText(/cosecha/), { target: { value: '2025-11-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cultivo' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/anterior a la siembra/);
    expect(calls('POST', '/cultivos')).toHaveLength(0);
  });

  it('409 cultivo_duplicado en español', async () => {
    routes = (_p, o) =>
      o?.method === 'POST' ? err(409, 'cultivo_duplicado', 'dup') : campoFixture('editor');
    renderEs(<CultivoNuevo campoId={CAMPO_ID} loteId={LOTE_ID} />);
    await screen.findByTestId('cultivo-nuevo');
    fireEvent.change(screen.getByLabelText('Cultivo'), { target: { value: 'Soja' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cultivo' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Ya existe ese cultivo/);
  });
});

describe('suelo', () => {
  beforeEach(() => {
    routes = (p, o) => {
      if (o?.method === 'POST') return {};
      if (p.endsWith('/lotes')) return { lotes: [{ id: LOTE_ID, name: 'General' }] };
      return campoFixture('responsable');
    };
  });

  it('sube el PDF por URL firmada y guarda el análisis con la clave', async () => {
    uploadMock.mockResolvedValue('campos/c/analisis_pdf/k.pdf');
    renderEs(<SueloNuevo campoId={CAMPO_ID} />);
    await screen.findByTestId('suelo-nuevo');
    // Un solo lote: queda elegido.
    await waitFor(() =>
      expect((screen.getByLabelText('Lote') as HTMLSelectElement).value).toBe(LOTE_ID),
    );
    fireEvent.change(screen.getByLabelText('pH'), { target: { value: '6,5' } });
    fireEvent.change(screen.getByLabelText(/Materia orgánica/), { target: { value: '3.1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar parámetro' }));
    fireEvent.change(screen.getByLabelText('Parámetro'), { target: { value: 'zn' } });
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '0,8' } });
    fireEvent.change(screen.getByLabelText('Unidad'), { target: { value: 'ppm' } });
    const pdf = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/PDF del informe/), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar análisis' }));
    await screen.findByTestId('suelo-guardado');

    expect(uploadMock).toHaveBeenCalledWith({ campoId: CAMPO_ID, kind: 'analisis_pdf', file: pdf });
    const body = calls('POST', '/analisis-suelo')[0]![1].body;
    expect(body).toMatchObject({
      loteId: LOTE_ID,
      ph: 6.5,
      moPct: 3.1,
      pPpm: null,
      otros: { zn: { valor: 0.8, unidad: 'ppm' } },
      pdfKey: 'campos/c/analisis_pdf/k.pdf',
    });
  });

  it('valida rangos y tipo de archivo', async () => {
    renderEs(<SueloNuevo campoId={CAMPO_ID} />);
    await screen.findByTestId('suelo-nuevo');
    await waitFor(() =>
      expect((screen.getByLabelText('Lote') as HTMLSelectElement).value).toBe(LOTE_ID),
    );
    fireEvent.change(screen.getByLabelText('pH'), { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar análisis' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/pH: debe estar entre 3 y 10/);

    fireEvent.change(screen.getByLabelText(/PDF del informe/), {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    expect((await screen.findByRole('alert')).textContent).toMatch(/debe ser un PDF/);
    expect(calls('POST', '/analisis-suelo')).toHaveLength(0);
  });

  it('si falla la subida del PDF no guarda el análisis', async () => {
    uploadMock.mockRejectedValue(err(0, 'network_error'));
    renderEs(<SueloNuevo campoId={CAMPO_ID} />);
    await screen.findByTestId('suelo-nuevo');
    await waitFor(() =>
      expect((screen.getByLabelText('Lote') as HTMLSelectElement).value).toBe(LOTE_ID),
    );
    fireEvent.change(screen.getByLabelText(/PDF del informe/), {
      target: { files: [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar análisis' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No se pudo conectar/);
    expect(calls('POST', '/analisis-suelo')).toHaveLength(0);
  });
});

describe('novedad', () => {
  const img = (n: string) => new File([n], `${n}.jpg`, { type: 'image/jpeg' });

  beforeEach(() => {
    routes = (p, o) => {
      if (o?.method === 'POST') return {};
      if (p.endsWith('/lotes'))
        return {
          lotes: [
            { id: LOTE_ID, name: 'A' },
            { id: 'l2', name: 'B' },
          ],
        };
      return campoFixture('responsable');
    };
    compressMock.mockImplementation(
      async (f: File) => new Blob([`c-${f.name}`], { type: 'image/jpeg' }),
    );
    let k = 0;
    uploadMock.mockImplementation(async () => `campos/c/novedad_foto/${++k}.jpg`);
  });

  it('comprime, sube cada foto y publica con las claves y el lote', async () => {
    renderEs(<NovedadNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('novedad-nueva');
    await screen.findByLabelText(/Lote/);
    fireEvent.change(screen.getByLabelText('¿Qué pasó?'), { target: { value: 'Hubo granizo' } });
    fireEvent.change(screen.getByLabelText(/Lote/), { target: { value: LOTE_ID } });
    fireEvent.change(screen.getByLabelText('Agregar fotos'), {
      target: { files: [img('a'), img('b')] },
    });
    await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(2));
    expect(compressMock).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Publicar novedad' }));
    await screen.findByTestId('novedad-guardada');

    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(uploadMock.mock.calls[0]![0]).toMatchObject({
      kind: 'novedad_foto',
      contentType: 'image/jpeg',
    });
    const body = calls('POST', '/novedades')[0]![1].body;
    expect(body).toMatchObject({
      texto: 'Hubo granizo',
      loteId: LOTE_ID,
      fotoKeys: ['campos/c/novedad_foto/1.jpg', 'campos/c/novedad_foto/2.jpg'],
    });
  });

  it('limita a 6 fotos', async () => {
    renderEs(<NovedadNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('novedad-nueva');
    const files = Array.from({ length: 8 }, (_, i) => img(`f${i}`));
    fireEvent.change(screen.getByLabelText('Agregar fotos'), { target: { files } });
    await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(6));
    expect(screen.getByRole('alert').textContent).toMatch(/hasta 6 fotos/);
  });

  it('si falla el POST, un reintento no vuelve a subir las fotos', async () => {
    let first = true;
    routes = (p, o) => {
      if (o?.method === 'POST') {
        const fail = first;
        first = false;
        return fail ? err(500, 'boom') : {};
      }
      return p.endsWith('/lotes') ? { lotes: [] } : campoFixture('responsable');
    };
    renderEs(<NovedadNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('novedad-nueva');
    fireEvent.change(screen.getByLabelText('¿Qué pasó?'), { target: { value: 'x' } });
    fireEvent.change(screen.getByLabelText('Agregar fotos'), { target: { files: [img('a')] } });
    await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Publicar novedad' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar novedad' }));
    await screen.findByTestId('novedad-guardada');
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it('exige texto', async () => {
    renderEs(<NovedadNueva campoId={CAMPO_ID} />);
    await screen.findByTestId('novedad-nueva');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar novedad' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Escribí el texto/);
  });
});
