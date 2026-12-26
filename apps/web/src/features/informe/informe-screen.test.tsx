// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE, messages } from '@/i18n/messages';
import { InformeScreen, informeQuery } from './informe-screen';

let rol: string | null = 'responsable';
vi.mock('@/features/carga/use-campo-carga', () => ({
  useCampoCarga: () => ({ status: 'ready', campo: { name: 'La Esperanza' }, rol }),
}));

const fetchMock = vi.fn();
beforeEach(() => {
  rol = 'responsable';
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response('{"semanas":[]}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ui = () =>
  render(
    <NextIntlClientProvider locale={LOCALE} messages={messages}>
      <InformeScreen campoId="c1" />
    </NextIntlClientProvider>,
  );

describe('informeQuery', () => {
  it('arma la query según el período', () => {
    const base = { formato: 'pdf' as const, secciones: ['lluvias' as const], desde: '', hasta: '' };
    expect(informeQuery({ ...base, periodo: 'anterior' })).toBe(
      'formato=pdf&secciones=lluvias&campana=anterior',
    );
    expect(
      informeQuery({ ...base, periodo: 'rango', desde: '2026-01-01', hasta: '2026-02-01' }),
    ).toContain('desde=2026-01-01&hasta=2026-02-01');
  });
});

describe('InformeScreen', () => {
  it('solo el responsable ve el formulario', () => {
    rol = 'lector';
    ui();
    expect(screen.getByTestId('informe-prohibido')).toBeTruthy();
  });

  it('descarga con las secciones elegidas', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/informe?')
        ? new Response('x', {
            status: 200,
            headers: { 'Content-Disposition': 'attachment; filename="a.pdf"' },
          })
        : new Response('{"semanas":[]}', { status: 200 }),
    );
    ui();
    fireEvent.click(screen.getByTestId('seccion-suelo'));
    fireEvent.click(screen.getByTestId('descargar'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('descargado'));
    const url = fetchMock.mock.calls
      .map((c) => c[0] as string)
      .find((u) => u.includes('/informe?'))!;
    expect(url).toContain('/campos/c1/informe?');
    expect(url).toContain('secciones=lluvias%2Ccultivos%2Cnovedades');
  });

  it('exige al menos una sección y muestra el error del servidor', async () => {
    ui();
    for (const s of ['lluvias', 'cultivos', 'suelo', 'novedades'])
      fireEvent.click(screen.getByTestId(`seccion-${s}`));
    fireEvent.click(screen.getByTestId('descargar'));
    expect(screen.getByRole('alert').textContent).toContain('al menos una');
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/informe?'))).toBe(false);

    fireEvent.click(screen.getByTestId('seccion-lluvias'));
    fetchMock.mockImplementation(async () => new Response('{}', { status: 403 }));
    fireEvent.click(screen.getByTestId('descargar'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('permiso'));
  });

  it('lista las semanas y baja el PDF de la elegida', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/resumen-semanal/semanas')
        ? new Response(
            JSON.stringify({
              semanas: [
                {
                  desde: '2026-12-21',
                  hasta: '2026-12-26',
                  completa: false,
                  mm: 12.5,
                  diasConLluvia: 2,
                  novedades: 1,
                },
                {
                  desde: '2026-12-14',
                  hasta: '2026-12-20',
                  completa: true,
                  mm: 0,
                  diasConLluvia: 0,
                  novedades: 0,
                },
              ],
            }),
            { status: 200 },
          )
        : new Response('pdf', {
            status: 200,
            headers: { 'Content-Disposition': 'attachment; filename="r.pdf"' },
          }),
    );
    ui();
    const btn = await screen.findByTestId('semana-pdf-2026-12-14');
    expect(screen.getByText(/Semana del 21\/12 al 26\/12/).textContent).toContain('en curso');
    fireEvent.click(btn);
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some((c) =>
          String(c[0]).includes('/campos/c1/resumen-semanal?semana=2026-12-14'),
        ),
      ).toBe(true),
    );
  });
});
