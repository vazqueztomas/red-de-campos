'use client';

import { useEffect } from 'react';
import { api } from '@/lib/api';

const KEY = 'tranquera_visita';

/**
 * Cuenta una visita anónima a la portada (una por pestaña): primer paso del embudo del super
 * admin. No manda nada personal; la API ignora la visita si hay sesión.
 */
export function VisitBeacon() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY)) return;
      sessionStorage.setItem(KEY, '1');
    } catch {
      return;
    }
    void api('/usage/visita', { method: 'POST' }).catch(() => undefined);
  }, []);
  return null;
}
