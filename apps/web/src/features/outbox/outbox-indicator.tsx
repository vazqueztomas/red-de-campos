'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { flushOutbox } from '@/lib/offline/outbox';
import { useOutboxSync } from './outbox-sync';
import { useAuthBlocked, useOutbox } from './use-outbox';

/** Contador global de lluvias pendientes de envío, con botón "Reintentar". Se monta en el shell. */
export function OutboxIndicator() {
  const t = useTranslations('outbox');
  useOutboxSync();
  const items = useOutbox();
  const authBlocked = useAuthBlocked();
  const [busy, setBusy] = useState(false);
  if (items.length === 0) return null;

  async function reintentar() {
    setBusy(true);
    try {
      await flushOutbox();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      data-testid="outbox-indicator"
      className="flex items-center gap-3 border-b border-aviso-borde bg-aviso px-4 py-2 text-sm font-semibold text-aviso-tinta"
    >
      <span>
        {authBlocked
          ? t('indicador.sesion', { n: items.length })
          : t('indicador.pendientes', { n: items.length })}
      </span>
      <button
        type="button"
        className="min-h-11 px-2 underline"
        disabled={busy}
        onClick={reintentar}
      >
        {t('reintentar')}
      </button>
    </div>
  );
}
