'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { btnPrimary, btnSecondary } from '@/features/campo-form/ui';
import type { OutboxItem } from '@/lib/offline/db';
import { descartar, flushOutbox, reintentarItem, resolverReemplazar } from '@/lib/offline/outbox';
import { useAuthBlocked, useOutbox } from './use-outbox';

/** Lluvias pendientes de envío de un campo (con su estado y la resolución de conflictos). */
export function OutboxLista({ campoId }: { campoId: string }) {
  const t = useTranslations('outbox');
  const items = useOutbox(campoId);
  const authBlocked = useAuthBlocked();
  const [busy, setBusy] = useState(false);
  if (items.length === 0) return null;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await flushOutbox();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2" aria-label={t('lista.titulo')} data-testid="outbox-lista">
      <h2 className="font-semibold">{t('lista.titulo')}</h2>
      {authBlocked && <p className="text-sm">{t('lista.sesion')}</p>}
      <ul className="space-y-2">
        {items.map((i) => (
          <li
            key={i.id}
            className="rounded border-[1.5px] bg-superficie p-3"
            data-testid="outbox-item"
            data-status={i.status}
          >
            <p>
              {i.fecha} · {i.mm} mm · <strong>{estado(t, i)}</strong>
            </p>
            {i.status === 'conflicto' && (
              <p className="text-sm">
                {i.existente
                  ? t('lista.conflicto', { mm: i.existente.mm, nuevo: i.mm })
                  : t('lista.conflictoSinDato')}
              </p>
            )}
            {i.status === 'error' && (
              <p className="text-sm text-peligro">
                {t('lista.motivo', { motivo: i.errorMessage ?? i.errorCode ?? '' })}
              </p>
            )}
            <div className="mt-2 flex gap-3">
              {i.status === 'conflicto' && i.existente && (
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={busy}
                  onClick={() => run(() => resolverReemplazar(i.id))}
                >
                  {t('lista.reemplazar')}
                </button>
              )}
              {i.status === 'error' && (
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={busy}
                  onClick={() => run(() => reintentarItem(i.id))}
                >
                  {t('reintentar')}
                </button>
              )}
              {i.status !== 'pendiente' && (
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={busy}
                  onClick={() => void descartar(i.id)}
                >
                  {t('lista.descartar')}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function estado(t: ReturnType<typeof useTranslations>, i: OutboxItem): string {
  return t(`estado.${i.status}`);
}
