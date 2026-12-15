'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useLaboresPendientes } from '@/features/labores/use-labores-pendientes';
import { flushTodo } from './flush-all';
import { useOutboxSync } from './outbox-sync';
import { useAuthBlocked, useOutbox } from './use-outbox';
import { useVisitasPendientes } from './use-visitas-pendientes';

/** Contador global de registros (lluvias y visitas) pendientes de envío, con botón "Reintentar". Se monta en el shell. */
export function OutboxIndicator() {
  const t = useTranslations('outbox');
  useOutboxSync();
  const lluvias = useOutbox();
  const visitas = useVisitasPendientes();
  const labores = useLaboresPendientes();
  const total = lluvias.length + visitas.length + labores.length;
  const authBlocked = useAuthBlocked();
  const [busy, setBusy] = useState(false);
  if (total === 0) return null;

  async function reintentar() {
    setBusy(true);
    try {
      await flushTodo();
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
          ? t('indicador.sesion', { n: total })
          : t('indicador.pendientes', { n: total })}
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
