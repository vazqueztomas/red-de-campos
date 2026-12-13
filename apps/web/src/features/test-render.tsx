import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { messages } from '@/i18n/messages';

/** Renderiza con los textos reales es-AR (así los tests verifican el copy de verdad). */
export function renderEs(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="es-AR" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}
