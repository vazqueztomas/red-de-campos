import { z } from 'zod';

/** Grupos de avisos push que la persona prende o apaga (cada `type` de notificación cae en uno). */
export const PUSH_GROUPS = [
  'solicitudes',
  'accesos',
  'lluvia',
  'pronostico',
  'recordatorios',
] as const;
export type PushGroup = (typeof PUSH_GROUPS)[number];

/** Suscripción de `PushSubscription.toJSON()` del navegador. */
export const PushSubscribeInput = z
  .object({
    endpoint: z.string().url().max(2048).startsWith('https://'),
    keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) }),
    userAgent: z.string().max(300).optional(),
  })
  .strict();
export type PushSubscribeInput = z.infer<typeof PushSubscribeInput>;

export const PushUnsubscribeInput = z.object({ endpoint: z.string().url().max(2048) }).strict();
export type PushUnsubscribeInput = z.infer<typeof PushUnsubscribeInput>;

export const PushPreferencesInput = z
  .object({
    solicitudes: z.boolean().optional(),
    accesos: z.boolean().optional(),
    lluvia: z.boolean().optional(),
    pronostico: z.boolean().optional(),
    recordatorios: z.boolean().optional(),
  })
  .strict();
export type PushPreferencesInput = z.infer<typeof PushPreferencesInput>;

export interface PushStateDto {
  /** false si el servidor no tiene claves VAPID: la pantalla oculta el interruptor. */
  configured: boolean;
  /** Clave pública VAPID (base64url) para `pushManager.subscribe`. */
  publicKey: string | null;
  /** Dispositivos con avisos activos para esta cuenta. */
  devices: number;
  groups: Record<PushGroup, boolean>;
}

/** Lo que viaja dentro del push (cifrado) y lee el service worker. Mínimo, sin datos sensibles. */
export interface PushPayload {
  title: string;
  body: string;
  /** Ruta interna a abrir al tocar el aviso. */
  url: string;
  /** Mismo tag = el aviso nuevo reemplaza al anterior. */
  tag?: string;
}
