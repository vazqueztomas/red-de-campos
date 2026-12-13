import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { messages } from '@/i18n/messages';

export const A1 = '11111111-1111-4111-8111-111111111111';
export const A2 = '22222222-2222-4222-8222-222222222222';

export const GEO_FIXTURES = {
  countries: { items: [{ code: 'AR', name: 'Argentina', campaignStartMonth: 7 }] },
  level1: {
    items: [{ id: A1, countryCode: 'AR', level: 1, parentId: null, name: 'Buenos Aires' }],
  },
  level2: {
    items: [{ id: A2, countryCode: 'AR', level: 2, parentId: A1, name: 'Pergamino' }],
  },
};

export function renderEs(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="es-AR" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}
