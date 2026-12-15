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
    fetchMock.mockResolvedValue(
      new Response('x', {
        status: 200,
        headers: { 'Content-Disposition': 'attachment; filename="a.pdf"' },
      }),
    );
    ui();
    fireEvent.click(screen.getByTestId('seccion-suelo'));
    fireEvent.click(screen.getByTestId('descargar'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('descargado'));
    const url = fetchMock.mock.calls[0]![0] as string;
    expect(url).toContain('/campos/c1/informe?');
    expect(url).toContain('secciones=lluvias%2Ccultivos%2Cnovedades');
  });

  it('exige al menos una sección y muestra el error del servidor', async () => {
    ui();
    for (const s of ['lluvias', 'cultivos', 'suelo', 'novedades'])
      fireEvent.click(screen.getByTestId(`seccion-${s}`));
    fireEvent.click(screen.getByTestId('descargar'));
    expect(screen.getByRole('alert').textContent).toContain('al menos una');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('seccion-lluvias'));
    fetchMock.mockResolvedValue(new Response('{}', { status: 403 }));
    fireEvent.click(screen.getByTestId('descargar'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('permiso'));
  });
});
