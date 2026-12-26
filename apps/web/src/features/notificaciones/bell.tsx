'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Icono } from '@/components/ui/lote';
import { useAuth } from '@/features/auth/auth-provider';
import { notificacionesApi } from './client';

export const BELL_POLL_MS = 60_000;
export const BELL_REFRESH_EVENT = 'campos:notifications-changed';

/** Avisa a la campanita que el contador cambió (p. ej. tras marcar como leídas). */
export function notifyBellRefresh() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BELL_REFRESH_EVENT));
}

/** Cantidad de avisos sin leer (se actualiza cada minuto y al marcar como leídos). */
export function useUnreadCount() {
  const { status } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await notificacionesApi.list({ unread: true, limit: 1 });
        if (!cancelled) setCount(res.unreadCount);
      } catch {
        // Sin conexión o sesión vencida: se conserva el último valor.
      }
    };
    void load();
    const timer = setInterval(load, BELL_POLL_MS);
    window.addEventListener(BELL_REFRESH_EVENT, load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener(BELL_REFRESH_EVENT, load);
    };
  }, [status]);
  return count;
}

export function NotificationBell() {
  const t = useTranslations('notificaciones');
  const { status } = useAuth();
  const count = useUnreadCount();

  if (status !== 'authenticated') return null;
  return (
    <Link
      href="/notificaciones"
      aria-label={count > 0 ? t('bell.labelUnread', { count }) : t('bell.label')}
      className="relative inline-flex min-h-12 min-w-12 items-center justify-center"
      data-testid="notification-bell"
    >
      <Icono nombre="campana" className="size-6" />
      {count > 0 && (
        <span
          data-testid="notification-count"
          className="absolute right-0.5 top-1.5 min-w-4 rounded-full bg-peligro px-1 text-center text-xs text-white"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
