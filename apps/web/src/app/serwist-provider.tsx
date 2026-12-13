'use client';

import { SerwistProvider as Provider } from '@serwist/turbopack/react';
import type { ComponentProps } from 'react';

/**
 * El SW solo se registra en producción: en dev el caché estorba al hot reload.
 * `reloadOnOnline` (true por defecto en Serwist) recarga la página al volver la conexión: borraba
 * lo que se estaba escribiendo offline. No hace falta: la outbox ya escucha `online` y sincroniza.
 */
export function SerwistProvider(props: ComponentProps<typeof Provider>) {
  return (
    <Provider
      reloadOnOnline={false}
      {...props}
      disable={process.env.NODE_ENV !== 'production'}
    />
  );
}
