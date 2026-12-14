// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE, messages } from '@/i18n/messages';
import { RecorridoScreen } from './recorrido-screen';

const apiMock = vi.fn();
let failNext = false;
vi.mock('@/lib/api', () => ({
  api: async (...a: unknown[]) => {
    if (failNext) throw new Error('x');
    return apiMock(...a);
  },
}));
vi.mock('./recorrido-map', () => ({ RecorridoMap: () => <div data-testid="mapa-mock" /> }));

const NOW = new Date('2026-12-13T12:00:00Z');
const campo = (id: string, name: string, lng: number, extra: object = {}) => ({
  id,
  name,
  localidad: 'Pergamino',
  area1Name: 'Buenos Aires',
  lat: -33.9,
  lng,
  role: 'lector',
  expiresAt: null,
  lluviaMm: null,
  ultimaLluvia: null,
  ...extra,
});

/** `datos`: respuesta de /me/recorrido/datos; `null` hace fallar ese pedido. */
let datos: ((q: Record<string, string>) => object) | null = null;

async function setup(items: object[]) {
  apiMock.mockImplementation(async (path: string, opts?: { query?: Record<string, string> }) => {
    if (path === '/me/recorrido/campos') return { dias: 5, items };
    if (path === '/me/recorrido/datos') {
      if (!datos) throw new Error('sin datos');
      return datos(opts?.query ?? {});
    }
    throw new Error(`ruta inesperada ${path}`);
  });
  render(
    <NextIntlClientProvider locale={LOCALE} messages={messages}>
      <RecorridoScreen now={NOW} />
    </NextIntlClientProvider>,
  );
  await act(async () => {});
}

const orden = () =>
  within(screen.getByTestId('recorrido-orden'))
    .getAllByRole('link')
    .map((a) => a.textContent);

beforeEach(() => {
  datos = null;
  apiMock.mockReset();
  failNext = false;
});
afterEach(cleanup);

describe('RecorridoScreen', () => {
  it('sin campos muestra el estado vacío', async () => {
    await setup([]);
    expect(screen.getByText(/Todavía no tenés campos para recorrer/)).toBeTruthy();
    expect(screen.queryByTestId('armar-recorrido')).toBeNull();
  });

  it('si falla la carga ofrece reintentar', async () => {
    failNext = true;
    await setup([]);
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar');
  });

  it('pide elegir al menos un campo', async () => {
    await setup([campo('1', 'A', -60)]);
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(screen.getByRole('alert').textContent).toContain('Elegí al menos un campo');
    expect(screen.queryByTestId('recorrido-resultado')).toBeNull();
  });

  it('arma el recorrido con los campos elegidos, al final el mojado, y totales', async () => {
    await setup([
      campo('1', 'Cerca', -60.0),
      campo('2', 'Mojado', -60.1, { lluviaMm: 40 }),
      campo('3', 'Lejos', -60.5),
      campo('4', 'No elegido', -61),
    ]);
    for (const n of ['Cerca', 'Mojado', 'Lejos']) {
      fireEvent.click(screen.getByLabelText(new RegExp(n)));
    }
    expect(screen.getByText('3 campos elegidos')).toBeTruthy();
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(orden()).toEqual(['Cerca', 'Lejos', 'Mojado']);
    expect(screen.getByText(/llovió 40 mm hace poco/)).toBeTruthy();
    expect(screen.getByTestId('recorrido-total').textContent).toMatch(/km/);
    const gm = screen.getByTestId('recorrido-gmaps') as HTMLAnchorElement;
    expect(gm.href).toContain('google.com/maps/dir');
  });

  it('muestra los decimales con coma, como el resto de la app', async () => {
    await setup([
      campo('1', 'Cerca', -60.0, { lluviaMm: 12.5 }),
      campo('2', 'Mojado', -60.1, { lluviaMm: 40.5 }),
    ]);
    expect(screen.getByText('Llovió 12,5 mm en los últimos 5 días')).toBeTruthy();
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(screen.getByText(/llovió 40,5 mm hace poco/)).toBeTruthy();
    expect(screen.getByTestId('recorrido-total').textContent).toMatch(/\d+(,\d)? km/);
    expect(screen.getByTestId('recorrido-total').textContent).not.toMatch(/\d\.\d/);
  });

  it('un acceso que vence pronto va primero y lo explica', async () => {
    await setup([
      campo('1', 'Cerca', -60.0),
      campo('2', 'Vence', -61, { expiresAt: '2026-12-15T12:00:00Z' }),
    ]);
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(orden()[0]).toBe('Vence');
    expect(screen.getByText(/Primero: tu acceso vence en 2 días/)).toBeTruthy();
  });

  it('permite reordenar a mano y volver a la sugerencia', async () => {
    await setup([campo('1', 'Uno', -60.0), campo('2', 'Dos', -60.2)]);
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    const inicial = orden();
    fireEvent.click(screen.getByLabelText(`Bajar ${inicial[0]}`));
    expect(orden()).toEqual([inicial[1], inicial[0]]);
    expect(screen.getByText(/Cambiaste el orden a mano/)).toBeTruthy();
    fireEvent.click(screen.getByText('Volver a la sugerencia'));
    expect(orden()).toEqual(inicial);
  });

  it('usa los km por camino que manda el servidor y marca su origen', async () => {
    datos = () => ({
      pares: [
        { desde: '1', hasta: '2', km: 40, minutos: 50, fuente: 'arcgis' },
        { desde: '2', hasta: '1', km: 40, minutos: 50, fuente: 'arcgis' },
      ],
      rutasProveedor: 'ArcGIS (Esri)',
      pronosticoFuente: null,
      pronostico: [],
    });
    await setup([campo('1', 'Uno', -60.0), campo('2', 'Dos', -60.2)]);
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(screen.getByTestId('recorrido-total').textContent).toContain('40 km');
    expect(screen.getByText(/40 km · 50 min · por camino/)).toBeTruthy();
    expect(screen.getByTestId('recorrido-fuentes').textContent).toContain('ArcGIS (Esri)');
    expect(screen.queryByText(/No pudimos calcular las rutas/)).toBeNull();
  });

  it('si fallan las rutas, estima en línea recta y lo dice', async () => {
    await setup([campo('1', 'Uno', -60.0), campo('2', 'Dos', -60.2)]);
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(screen.getByText(/No pudimos calcular las rutas por camino/)).toBeTruthy();
    expect(screen.getByTestId('recorrido-total').textContent).toContain('(estimado)');
    expect(screen.getAllByText(/estimado en línea recta/).length).toBeGreaterThan(0);
  });

  it('con lluvia prevista visita antes ese campo, lo explica y muestra la fuente', async () => {
    datos = () => ({
      pares: [],
      rutasProveedor: null,
      pronosticoFuente: {
        nombre: 'MET Noruega',
        url: 'https://api.met.no/',
        licencia: 'CC BY 4.0',
      },
      pronostico: [
        { campoId: '1', mm3d: 0, mm7d: 0 },
        { campoId: '2', mm3d: 18.5, mm7d: 30 },
      ],
    });
    await setup([campo('1', 'Cerca', -60.0), campo('2', 'Lejos', -60.5)]);
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(orden()).toEqual(['Lejos', 'Cerca']);
    expect(
      screen.getByText('Antes de que llueva: se esperan 18,5 mm en los próximos 3 días.'),
    ).toBeTruthy();
    expect(screen.getByText('Se esperan 18,5 mm en los próximos 3 días')).toBeTruthy();
    expect(screen.getByText('No se espera lluvia en los próximos 3 días')).toBeTruthy();
    expect(screen.getByTestId('recorrido-fuentes').textContent).toContain(
      'MET Noruega (CC BY 4.0)',
    );
  });

  it('lista las razones de cada campo: lluvia con hace cuántos días, distancia y por qué va primero', async () => {
    await setup([
      campo('1', 'Campo de Tomas', -60.0, { lluviaMm: 12, ultimaLluvia: '2026-12-10' }),
      campo('2', 'Campo de Patricio', -60.2, { lluviaMm: 14, ultimaLluvia: '2026-12-11' }),
    ]);
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    const razones = within(screen.getByTestId('recorrido-orden'))
      .getAllByTestId('parada-razones')
      .map((ul) =>
        within(ul)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      );
    expect(razones).toHaveLength(2);
    const todas = razones.flat();
    expect(todas).toContain('Llovió 12 mm, la última lluvia fue hace 3 días');
    expect(todas).toContain('Llovió 14 mm, la última lluvia fue hace 2 días');
    expect(todas).toContain('Es el mejor campo para empezar');
    expect(todas.some((r) => /^A [\d,]+ km del campo anterior$/.test(r ?? ''))).toBe(true);
  });

  it('desde mi ubicación usa la posición del dispositivo', async () => {
    const getCurrentPosition = vi.fn((ok: (p: unknown) => void) =>
      ok({ coords: { latitude: -33.9, longitude: -59.9 } }),
    );
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition },
      configurable: true,
    });
    await setup([campo('1', 'Lejos', -61), campo('2', 'Cerca', -60)]);
    fireEvent.click(screen.getByText('Elegir todos'));
    fireEvent.click(screen.getByLabelText('Desde donde estoy ahora'));
    await act(async () => {});
    fireEvent.click(screen.getByTestId('armar-recorrido'));
    await act(async () => {});
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(orden()).toEqual(['Cerca', 'Lejos']);
  });
});
