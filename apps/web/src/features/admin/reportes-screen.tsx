'use client';

import type { AdminAccion } from '@campos/shared/moderation';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { formatDateTime } from '@/features/accesos/dates';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { adminApi, type Reporte, type ReporteStatus, type ReportesBase } from './client';

const FILTERS: ReporteStatus[] = ['abierto', 'resuelto', 'descartado'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ReportesScreen({ base = '/admin/reportes' }: { base?: ReportesBase } = {}) {
  const t = useTranslations('admin');
  const [status, setStatus] = useState<ReporteStatus>('abierto');
  const [items, setItems] = useState<Reporte[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await adminApi.list(status, base)).items);
      setState('ready');
    } catch {
      setState('error');
    }
  }, [status, base]);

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
      await adminApi.update(
        r.id,
        {
          status: next,
          nota: nota.trim() || undefined,
          accion,
        },
        base,
      );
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
    <main
      className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6"
      data-testid="admin-reportes"
    >
      <h1 className="text-2xl leading-tight">{t('reportes.title')}</h1>
      <div role="tablist" className="flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={status === f}
            onClick={() => setStatus(f)}
            className={`inline-flex min-h-12 items-center justify-center rounded border-[1.5px] px-4 py-2 text-sm font-semibold ${status === f ? 'border-cultivo bg-cultivo text-white' : 'border-linea-fuerte bg-superficie'}`}
          >
            {t(`reportes.filter.${f}`)}
          </button>
        ))}
      </div>
      {feedback && (
        <p
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={feedback.kind === 'error' ? 'text-peligro' : 'text-cultivo'}
        >
          {feedback.text}
        </p>
      )}
      {state === 'loading' && <p role="status">{t('reportes.loading')}</p>}
      {state === 'error' && <p role="alert">{t('reportes.loadError')}</p>}
      {state === 'ready' && items.length === 0 && (
        <p className="text-tinta-2">{t('reportes.empty')}</p>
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
    <li
      className="rounded border-[1.5px] border-linea-fuerte bg-superficie p-4"
      data-testid={`reporte-${r.id}`}
    >
      <p className="font-medium">
        {t(`reportes.tipo.${r.tipo}`)} ·{' '}
        <Link href={paths.campo(r.campoId)} className="underline">
          {t('reportes.campo', { name: r.campoName })}
        </Link>{' '}
        {r.campoHidden && <span className="text-sm text-peligro">({t('reportes.hidden')})</span>}
      </p>
      <p className="text-sm text-tinta-2">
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
              className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2"
            />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col text-sm">
              {t('reportes.transferLabel')}
              <input
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2 font-mono text-xs"
              />
            </label>
            <button
              type="button"
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold text-sm"
              onClick={() => setUserId(r.reporterId)}
            >
              {t('reportes.useReporter')}
            </button>
            <button
              type="button"
              disabled={!validUser}
              className="inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-50"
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
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-peligro bg-superficie px-4 py-2 font-semibold text-peligro"
              onClick={() => onResolve(r, 'resuelto', nota, { tipo: 'ocultar_campo' })}
            >
              {t('reportes.hide')}
            </button>
            <button
              type="button"
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold"
              onClick={() => onResolve(r, 'resuelto', nota)}
            >
              {t('reportes.resolve')}
            </button>
            <button
              type="button"
              className="inline-flex min-h-12 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 font-semibold"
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
