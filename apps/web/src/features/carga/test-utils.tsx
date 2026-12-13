import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { messages } from '@/i18n/messages';

export function renderEs(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="es-AR" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

export const CAMPO_ID = '11111111-1111-4111-8111-111111111111';
export const LOTE_ID = '22222222-2222-4222-8222-222222222222';
export const PLUVIO_ID = '33333333-3333-4333-8333-333333333333';

export function campoFixture(access: string, extra: Record<string, unknown> = {}) {
  return {
    id: CAMPO_ID,
    name: 'La Esperanza',
    modoLotes: true,
    location: { lat: -33.89, lng: -60.57 },
    access,
    ...extra,
  };
}
