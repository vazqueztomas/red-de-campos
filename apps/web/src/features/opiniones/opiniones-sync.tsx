'use client';

import { useEffect } from 'react';
import { flushOpiniones } from '@/lib/offline/opiniones';

const REINTENTO_MS = 60_000;

/** Reenvía las opiniones guardadas sin señal: al abrir la app, al volver `online` y cada minuto. No necesita sesión. */
export function OpinionesSync() {
  useEffect(() => {
    const flush = () => void flushOpiniones().catch(() => {});
    flush();
    window.addEventListener('online', flush);
    const timer = window.setInterval(() => {
      if (navigator.onLine) flush();
    }, REINTENTO_MS);
    return () => {
      window.removeEventListener('online', flush);
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
