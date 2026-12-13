/// <reference no-default-lib="true" />
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { defaultCache } from '@serwist/turbopack/worker';
import { NetworkOnly, type PrecacheEntry, Serwist, type SerwistGlobalConfig } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  // Decisión 9.2: el SW NO cachea respuestas de la API. `defaultCache` trae una regla NetworkFirst
  // ("apis") para `/api/*` que guardaría fichas y datos personales en Cache Storage, fuera del
  // control de `clearOfflineData()` (quedarían tras cerrar sesión) y duplicando la caché de
  // IndexedDB, que es la única fuente offline (con ETag y borrado en 403/404/logout). Esta regla va
  // primero y gana: `/api/*` siempre va a la red.
  runtimeCaching: [
    {
      matcher: ({ url }) => url.pathname.startsWith('/api/'),
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        url: '/~offline',
        matcher({ request }) {
          return request.destination === 'document';
        },
      },
    ],
  },
});

serwist.addEventListeners();
