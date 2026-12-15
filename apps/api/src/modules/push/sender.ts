import * as webpush from 'web-push';
import type { Config } from '../../config';

// web-push 4 es ESM puro y sin export por defecto: import de namespace ESTÁTICO. Con un `require`
// dinámico Vercel no lo copia a la Function ("Cannot find module 'web-push'").

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type SendResult = { ok: true } | { ok: false; gone: boolean; error: string };

/** Puerto de envío: `web-push` en producción, un fake en los tests. */
export interface PushSender {
  readonly publicKey: string;
  send(target: PushTarget, payload: string): Promise<SendResult>;
}

/** `null` si faltan las claves VAPID (avisos push apagados). */
export function createWebPushSender(config: Config): PushSender | null {
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv } = config;
  const subject = config.VAPID_SUBJECT ?? 'https://tranquera-app.vercel.app';
  if (!pub || !priv) return null;
  const details = { subject, publicKey: pub, privateKey: priv };
  return {
    publicKey: pub,
    async send(target, payload) {
      try {
        await webpush.sendNotification(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
          payload,
          { vapidDetails: details, TTL: 24 * 3600, urgency: 'normal', timeout: 10_000 },
        );
        return { ok: true };
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        return {
          ok: false,
          // 404/410: la suscripción ya no existe (desinstalaron la app o revocaron el permiso).
          gone: status === 404 || status === 410,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
  };
}
