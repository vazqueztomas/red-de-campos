'use client';

import type { NotificationDto } from '@campos/shared/notifications';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { formatDateTime } from '@/features/accesos/dates';
import { AvisosPanel } from '@/features/avisos/avisos-panel';
import { notifyBellRefresh } from './bell';
import { notificacionesApi } from './client';
import { describeNotification } from './describe';

export function NotificacionesList() {
  const t = useTranslations('notificaciones');
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(async () => {
    try {
      const res = await notificacionesApi.list({ unread: onlyUnread });
      setItems(res.items);
      setUnreadCount(res.unreadCount);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [onlyUnread]);

  useEffect(() => {
    void load();
  }, [load]);

  const markRead = async (body: { ids: string[] } | { all: true }) => {
    try {
      await notificacionesApi.markRead(body);
      await load();
      notifyBellRefresh();
    } catch {
      setState('error');
    }
  };

  const roleLabel = (r: string) => (t.has(`roles.${r}`) ? t(`roles.${r}`) : r);

  return (
    <main
      className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6"
      data-testid="notificaciones"
    >
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl leading-tight">{t('title')}</h1>
        <div className="flex flex-wrap items-center justify-between gap-3 text-base">
          <label className="flex min-h-14 items-center gap-2">
            <input
              type="checkbox"
              checked={onlyUnread}
              onChange={(e) => setOnlyUnread(e.target.checked)}
            />
            {t('onlyUnread')}
          </label>
          <button
            type="button"
            disabled={unreadCount === 0}
            className="inline-flex min-h-14 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold disabled:opacity-50"
            onClick={() => markRead({ all: true })}
          >
            {t('markAll')}
          </button>
        </div>
      </header>

      <AvisosPanel />

      {state === 'loading' && <p role="status">{t('loading')}</p>}
      {state === 'error' && <p role="alert">{t('loadError')}</p>}
      {state === 'ready' && items.length === 0 && (
        <p className="rounded border-[1.5px] border-dashed border-linea-fuerte p-6 text-center text-lg text-tinta-2">
          {t('empty')}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {items.map((n) => {
          const view = describeNotification(n, roleLabel);
          const text = t(`types.${view.key}`, view.values);
          const unread = n.readAt === null;
          return (
            <li
              key={n.id}
              data-testid={`notification-${n.id}`}
              className={`flex items-start justify-between gap-3 rounded border-[1.5px] p-4 text-lg ${unread ? 'border-cultivo bg-cultivo-suave font-semibold' : 'border-linea-fuerte bg-superficie'}`}
            >
              <div className="flex flex-col gap-1">
                {view.href ? (
                  <Link
                    href={view.href}
                    onClick={() => {
                      if (unread) void markRead({ ids: [n.id] });
                    }}
                    className="underline decoration-2"
                  >
                    {text}
                  </Link>
                ) : (
                  <span>{text}</span>
                )}
                <time dateTime={n.createdAt} className="text-sm text-tinta-2">
                  {formatDateTime(n.createdAt)}
                </time>
              </div>
              {unread && (
                <button
                  type="button"
                  className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold underline"
                  onClick={() => markRead({ ids: [n.id] })}
                >
                  {t('markOne')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
