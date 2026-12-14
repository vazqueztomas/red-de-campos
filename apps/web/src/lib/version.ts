/**
 * Versión de la app. La fija semantic-release en `apps/web/package.json` al publicar un release y
 * `next.config.ts` la expone como `NEXT_PUBLIC_APP_VERSION` en el build.
 */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '0.0.0';

/** Texto del pie: "Tranquera v0.1.0 BETA". */
export const APP_VERSION_LABEL = `Tranquera v${APP_VERSION} BETA`;
