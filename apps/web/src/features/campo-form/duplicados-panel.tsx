'use client';

import type { PublicCampo } from '@campos/shared/campos';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { btnSecondary } from './ui';

type ReportState = 'idle' | 'sending' | 'done' | 'error';

interface Props {
  duplicates: PublicCampo[];
}

export function DuplicadosPanel({ duplicates }: Props) {
  const t = useTranslations('campo.crear.duplicados');
  const [reports, setReports] = useState<Record<string, ReportState>>({});

  async function reportar(id: string) {
    setReports((r) => ({ ...r, [id]: 'sending' }));
    try {
      await api(`/campos/${id}/reportes`, { method: 'POST', body: { tipo: 'es_mio' } });
      setReports((r) => ({ ...r, [id]: 'done' }));
    } catch {
      setReports((r) => ({ ...r, [id]: 'error' }));
    }
  }

  return (
    <section className="space-y-4" data-testid="duplicados">
      <h2 className="text-lg font-semibold">{t('titulo')}</h2>
      <p className="text-sm text-tinta-2">{t('ayuda')}</p>
      <ul className="space-y-3">
        {duplicates.map((d) => {
          const state = reports[d.id] ?? 'idle';
          return (
            <li key={d.id} className="rounded border border-linea-fuerte p-3">
              <p className="font-medium">{d.name}</p>
              <p className="text-sm text-tinta-2">
                {[d.localidad, d.area2?.name, d.area1?.name].filter(Boolean).join(', ')}
              </p>
              <p className="text-sm text-tinta-2">
                {t('superficie', { rango: d.superficieRango })}
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link href={paths.campo(d.id)} className={btnSecondary}>
                  {t('esEste')}
                </Link>
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={state === 'sending' || state === 'done'}
                  onClick={() => void reportar(d.id)}
                >
                  {state === 'sending' ? t('reportando') : t('esMio')}
                </button>
              </div>
              {state === 'done' && (
                <p role="status" className="mt-2 text-sm text-cultivo">
                  {t('reportado')}
                </p>
              )}
              {state === 'error' && (
                <p role="alert" className="mt-2 text-sm text-peligro">
                  {t('errorReporte')}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
