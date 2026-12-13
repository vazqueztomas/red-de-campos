'use client';

import type { AdminAccion } from '@campos/shared/moderation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { formatDateTime } from '@/features/accesos/dates';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { adminApi, type Reporte, type ReporteStatus } from './client';

const FILTERS: ReporteStatus[] = ['abierto', 'resuelto', 'descartado'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ReportesScreen() {
  const t = useTranslations('admin');
  const [status, setStatus] = useState<ReporteStatus>('abierto');
  const [items, setItems] = useState<Reporte[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await adminApi.list(status)).items);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [status]);

  useEffect(() => {
    setState('loading');
    void load();
  }, [load]);

  const resolve = async (
    r: Reporte,
    next: ReporteStatus,
    nota: string,
    accion?: AdminAccion,
  ): Promise<boolean> => {
    try {
      await adminApi.update(r.id, {
        status: next,
        nota: nota.trim() || undefined,
        accion,
      });
      setFeedback({ kind: 'ok', text: t('reportes.updated') });
      await load();
      return true;
    } catch (e) {
      setFeedback({
        kind: 'error',
        text: errorMessage(t, 'reportes.errors', e, 'reportes.genericError'),
      });
      return false;
    }
  };

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4" data-testid="admin-reportes">
      <h1 className="text-xl font-semibold">{t('reportes.title')}</h1>
      <div role="tablist" className="flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={status === f}
            onClick={() => setStatus(f)}
            className={`rounded border px-3 py-1 text-sm ${status === f ? 'bg-green-700 text-white' : ''}`}
          >
            {t(`reportes.filter.${f}`)}
          </button>
        ))}
      </div>
      {feedback && (
        <p
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={feedback.kind === 'error' ? 'text-red-700' : 'text-green-800'}
        >
          {feedback.text}
        </p>
      )}
      {state === 'loading' && <p role="status">{t('reportes.loading')}</p>}
      {state === 'error' && <p role="alert">{t('reportes.loadError')}</p>}
      {state === 'ready' && items.length === 0 && (
        <p className="opacity-70">{t('reportes.empty')}</p>
      )}
      <ul className="flex flex-col gap-3">
        {items.map((r) => (
          <ReporteRow key={r.id} reporte={r} onResolve={resolve} />
        ))}
      </ul>
    </main>
  );
}

function ReporteRow({
  reporte: r,
  onResolve,
}: {
  reporte: Reporte;
  onResolve: (
    r: Reporte,
    status: ReporteStatus,
    nota: string,
    accion?: AdminAccion,
  ) => Promise<boolean>;
}) {
  const t = useTranslations('admin');
  const [nota, setNota] = useState('');
  const [userId, setUserId] = useState('');
  const open = r.status === 'abierto';
  const validUser = UUID_RE.test(userId.trim());
  return (
    <li className="rounded border p-3" data-testid={`reporte-${r.id}`}>
      <p className="font-medium">
        {t(`reportes.tipo.${r.tipo}`)} ·{' '}
        <Link href={paths.campo(r.campoId)} className="underline">
          {t('reportes.campo', { name: r.campoName })}
        </Link>{' '}
        {r.campoHidden && <span className="text-sm text-red-700">({t('reportes.hidden')})</span>}
      </p>
      <p className="text-sm opacity-70">
        {t('reportes.reportedBy', { nombre: r.reporterNombre })} · {formatDateTime(r.createdAt)}
      </p>
      {r.detalle && <p className="mt-1 text-sm">{r.detalle}</p>}
      {r.nota && !open && <p className="mt-1 text-sm italic">{r.nota}</p>}
      {open && (
        <div className="mt-3 flex flex-col gap-2">
          <label className="flex flex-col text-sm">
            {t('reportes.nota')}
            <textarea
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={2000}
              className="rounded border px-2 py-1"
            />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col text-sm">
              {t('reportes.transferLabel')}
              <input
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="rounded border px-2 py-1 font-mono text-xs"
              />
            </label>
            <button
              type="button"
              className="rounded border px-2 py-1 text-sm"
              onClick={() => setUserId(r.reporterId)}
            >
              {t('reportes.useReporter')}
            </button>
            <button
              type="button"
              disabled={!validUser}
              className="rounded bg-green-700 px-3 py-1 text-white disabled:opacity-50"
              onClick={() =>
                onResolve(r, 'resuelto', nota, {
                  tipo: 'transferir_responsable',
                  userId: userId.trim(),
                })
              }
            >
              {t('reportes.transfer')}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded border border-red-700 px-3 py-1 text-red-700"
              onClick={() => onResolve(r, 'resuelto', nota, { tipo: 'ocultar_campo' })}
            >
              {t('reportes.hide')}
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => onResolve(r, 'resuelto', nota)}
            >
              {t('reportes.resolve')}
            </button>
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => onResolve(r, 'descartado', nota)}
            >
              {t('reportes.discard')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
