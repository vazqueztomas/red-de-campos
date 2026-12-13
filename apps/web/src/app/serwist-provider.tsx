'use client';

import { SerwistProvider as Provider } from '@serwist/turbopack/react';
import type { ComponentProps } from 'react';

/** El SW solo se registra en producción: en dev el caché estorba al hot reload. */
export function SerwistProvider(props: ComponentProps<typeof Provider>) {
  return <Provider {...props} disable={process.env.NODE_ENV !== 'production'} />;
}
