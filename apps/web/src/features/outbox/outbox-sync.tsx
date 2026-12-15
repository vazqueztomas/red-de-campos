'use client';

import { useEffect } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { setAuthBlocked } from '@/lib/offline/outbox';
import { flushTodo } from './flush-all';

const REINTENTO_MS = 60_000;

/** Dispara el flush: al abrir la app, al volver `online` y periódicamente mientras haya sesión. */
export function useOutboxSync(): void {
  const { status } = useAuth();
  useEffect(() => {
    if (status !== 'authenticated') return;
    // Volvió a haber sesión: se levanta el freno por 401.
    setAuthBlocked(false);
    const flush = () => void flushTodo();
    flush();
    window.addEventListener('online', flush);
    const timer = window.setInterval(() => {
      if (navigator.onLine) flush();
    }, REINTENTO_MS);
    return () => {
      window.removeEventListener('online', flush);
      window.clearInterval(timer);
    };
  }, [status]);
}
