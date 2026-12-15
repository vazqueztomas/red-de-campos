/** Utilidades del navegador para los avisos push (sin React, fáciles de testear). */

export type PushSupport =
  /** Puede suscribirse ya mismo. */
  | 'supported'
  /** iPhone/iPad con Safari común: solo funciona con la app instalada en el inicio. */
  | 'ios-install'
  | 'unsupported';

interface Env {
  userAgent: string;
  maxTouchPoints?: number;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}

export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  // iPadOS 13+ se presenta como Mac: se distingue por la pantalla táctil.
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

export function detectSupport(env: Env): PushSupport {
  const capable = env.hasServiceWorker && env.hasPushManager && env.hasNotification;
  if (capable) return 'supported';
  if (isIos(env.userAgent, env.maxTouchPoints) && !env.standalone) return 'ios-install';
  return 'unsupported';
}

export function currentEnv(): Env {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints,
    standalone: nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches,
    hasServiceWorker: 'serviceWorker' in navigator,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
  };
}

/** Clave pública VAPID (base64url) → bytes, como pide `pushManager.subscribe`. */
export function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const padded = (b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
