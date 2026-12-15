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

// --- Avisos push -------------------------------------------------------------------------
// El payload lo arma la API (`modules/push`): { title, body, url, tag? }. Es mínimo a propósito
// (nombre del campo y tipo de aviso, nada de ubicación ni datos de suelo).
interface PushData {
  title?: unknown;
  body?: unknown;
  url?: unknown;
  tag?: unknown;
}

/** Solo rutas internas: un push nunca puede mandar a otro sitio. */
function safeUrl(u: unknown): string {
  return typeof u === 'string' && u.startsWith('/') && !u.startsWith('//') ? u : '/notificaciones';
}

self.addEventListener('push', (event) => {
  let data: PushData = {};
  try {
    data = event.data ? (event.data.json() as PushData) : {};
  } catch {
    // Sin payload legible: se muestra un aviso genérico (iOS exige mostrar siempre una notificación).
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Tranquera';
  const options: NotificationOptions = {
    body: typeof data.body === 'string' ? data.body : 'Tenés un aviso nuevo.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: safeUrl(data.url) },
    ...(typeof data.tag === 'string' ? { tag: data.tag } : {}),
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = safeUrl((event.notification.data as { url?: unknown } | undefined)?.url);
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin && 'focus' in w) {
          await w.focus();
          if ('navigate' in w) await (w as WindowClient).navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// Si el navegador renueva la suscripción, se vuelve a registrar sola (sin sesión visible).
self.addEventListener('pushsubscriptionchange', (event) => {
  const e = event as Event & { waitUntil(p: Promise<unknown>): void };
  e.waitUntil(
    (async () => {
      const old = await self.registration.pushManager.getSubscription();
      const key = old?.options.applicationServerKey;
      if (!key) return;
      const fresh = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      await fetch('/api/push/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'X-Requested-With': 'campos' },
        body: JSON.stringify(fresh.toJSON()),
      });
    })().catch(() => {}),
  );
});
