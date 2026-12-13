// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE, messages } from '@/i18n/messages';
import { SearchScreen } from './search-screen';

const apiMock = vi.fn();
vi.mock('@/lib/api', () => ({ api: (...a: unknown[]) => apiMock(...a) }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/map', () => ({ Mapa: () => <div data-testid="mapa" /> }));

const campo = (id: string, name: string) => ({
  id,
  name,
  localidad: 'Pergamino',
  countryCode: 'AR',
  area1: { id: 'a1', name: 'Buenos Aires' },
  area2: null,
  ubicacionAprox: { lat: -33.9, lng: -60.5 },
  superficieRango: '100–500',
});

function searchCalls() {
  return apiMock.mock.calls.filter((c) => c[0] === '/search/campos');
}

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

function setup() {
  return render(
    <NextIntlClientProvider locale={LOCALE} messages={messages}>
      <SearchScreen />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string) => {
    if (path === '/countries') return { items: [{ code: 'AR', name: 'Argentina' }] };
    if (path === '/admin-areas') return { items: [{ id: 'a1', name: 'Buenos Aires' }] };
    return { items: [campo('c1', 'La Esperanza')], offset: 0, hasMore: true };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('SearchScreen', () => {
  it('renderiza resultados y el botón de ver más', async () => {
    setup();
    await flush();
    expect(screen.getByText('La Esperanza')).toBeTruthy();
    expect(screen.getByText('Ver más')).toBeTruthy();
  });

  it('espera 300 ms de debounce antes de buscar por texto', async () => {
    setup();
    await flush();
    const before = searchCalls().length;
    fireEvent.change(screen.getByLabelText('Nombre o localidad'), {
      target: { value: 'esperansa' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(searchCalls().length).toBe(before);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(searchCalls().length).toBe(before + 1);
    expect(searchCalls().at(-1)?.[1].query).toMatchObject({ q: 'esperansa', offset: 0 });
  });

  it('envía lat/lng al usar "Cerca de mí"', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok: (p: unknown) => void) =>
          ok({ coords: { latitude: -33.9, longitude: -60.5 } }),
      },
    });
    setup();
    await flush();
    fireEvent.click(screen.getByText('Cerca de mí'));
    await flush();
    expect(searchCalls().at(-1)?.[1].query).toMatchObject({ lat: -33.9, lng: -60.5 });
    expect(screen.getByTestId('near-active')).toBeTruthy();
  });

  it('envía area1Id al filtrar por provincia', async () => {
    setup();
    await flush();
    fireEvent.change(screen.getByLabelText('Provincia'), { target: { value: 'a1' } });
    await flush();
    expect(searchCalls().at(-1)?.[1].query).toMatchObject({ area1Id: 'a1' });
  });

  it('pagina con offset igual a la cantidad ya cargada', async () => {
    setup();
    await flush();
    fireEvent.click(screen.getByText('Ver más'));
    await flush();
    expect(searchCalls().at(-1)?.[1].query).toMatchObject({ offset: 1 });
  });

  it('muestra el estado vacío', async () => {
    apiMock.mockImplementation(async (path: string) =>
      path === '/search/campos' ? { items: [], offset: 0, hasMore: false } : { items: [] },
    );
    setup();
    await flush();
    expect(screen.getByTestId('search-empty')).toBeTruthy();
  });

  it('muestra el error y reintenta', async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/search/campos') throw new Error('boom');
      return { items: [] };
    });
    setup();
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('No pudimos buscar');
    const before = searchCalls().length;
    fireEvent.click(screen.getByText('Reintentar'));
    await flush();
    expect(searchCalls().length).toBe(before + 1);
  });

  it('cambia a la vista de mapa', async () => {
    setup();
    await flush();
    fireEvent.click(screen.getByText('Mapa'));
    expect(screen.getByTestId('search-map')).toBeTruthy();
  });
});
