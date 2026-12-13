'use client';

import { useEffect, useState } from 'react';
import { api } from './api';

export interface AppConfig {
  /** `false` con `MAIL_DRIVER=off` en la API: no hay verificación, recuperación ni invitaciones por email. */
  emailEnabled: boolean;
}

let cached: Promise<AppConfig> | null = null;

/** `GET /config` una vez por carga de página. Si falla, se asume la config completa (con email). */
export function fetchAppConfig(): Promise<AppConfig> {
  cached ??= api<AppConfig>('/config').catch(() => {
    cached = null;
    return { emailEnabled: true };
  });
  return cached;
}

/** Solo para tests. */
export function resetAppConfigCache() {
  cached = null;
}

/**
 * ¿La app manda emails? Mientras carga devuelve `true` (lo de siempre) y oculta lo que depende del
 * email recién cuando la API confirma que no hay.
 */
export function useEmailEnabled(): boolean {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    let alive = true;
    void fetchAppConfig().then((c) => {
      if (alive) setEnabled(c.emailEnabled !== false);
    });
    return () => {
      alive = false;
    };
  }, []);
  return enabled;
}
