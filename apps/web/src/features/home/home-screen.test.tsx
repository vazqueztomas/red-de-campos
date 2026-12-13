// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE, messages } from '@/i18n/messages';
import { HomeScreen } from './home-screen';
import { daysUntil } from './types';

const apiMock = vi.fn();
let failNext = false;
vi.mock('@/lib/api', () => ({
  api: async (...a: unknown[]) => {
    if (failNext) throw new Error('x');
    return apiMock(...a);
  },
}));

const NOW = new Date('2026-12-13T12:00:00Z');
const item = (id: string, name: string, role: string, expiresAt: string | null) => ({
  id,
  name,
  localidad: 'Pergamino',
  area1: { id: 'a1', name: 'Buenos Aires' },
  role,
  expiresAt,
});

async function setup() {
  render(
    <NextIntlClientProvider locale={LOCALE} messages={messages}>
      <HomeScreen now={NOW} />
    </NextIntlClientProvider>,
  );
  await act(async () => {});
}

beforeEach(() => {
  apiMock.mockReset();
  failNext = false;
});
afterEach(cleanup);

describe('daysUntil', () => {
  it('redondea hacia arriba y no baja de 0', () => {
    expect(daysUntil('2026-12-20T11:00:00Z', NOW)).toBe(7);
    expect(daysUntil('2026-12-01T00:00:00Z', NOW)).toBe(0);
    expect(daysUntil(null, NOW)).toBeNull();
  });
});

describe('HomeScreen', () => {
  it('separa mis campos de los campos con acceso y muestra el badge de vencimiento', async () => {
    apiMock.mockResolvedValue({
      items: [
        item('1', 'La Esperanza', 'responsable', null),
        item('2', 'El Ombú', 'lector', '2026-12-18T12:00:00Z'),
      ],
    });
    await setup();
    expect(apiMock).toHaveBeenCalledWith('/me/campos');
    const mis = screen.getByTestId('mis-campos');
    const acc = screen.getByTestId('campos-con-acceso');
    expect(mis.textContent).toContain('La Esperanza');
    expect(mis.textContent).not.toContain('El Ombú');
    expect(acc.textContent).toContain('El Ombú');
    expect(acc.textContent).toContain('Lector');
    expect(screen.getAllByTestId('expiry-badge')).toHaveLength(1);
    expect(screen.getByTestId('expiry-badge').textContent).toBe('vence en 5 días');
  });

  it('muestra estados vacíos', async () => {
    apiMock.mockResolvedValue({ items: [] });
    await setup();
    expect(screen.getByText('Todavía no cargaste ningún campo.')).toBeTruthy();
  });

  it('muestra error', async () => {
    // Rechazo creado dentro del código bajo prueba (no por el spy), para no dejarlo "sin manejar".
    failNext = true;
    await setup();
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar');
  });
});
