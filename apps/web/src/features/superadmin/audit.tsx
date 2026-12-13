'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { type Paged, type SaAuditEntry, superAdminApi } from './client';
import { card, fmtFecha } from './shell';
import { Pager } from './users';

export function SuperAdminAudit() {
  const t = useTranslations('superadmin');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<SaAuditEntry> | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    superAdminApi
      .audit(page)
      .then(setData)
      .catch(() => setError(true));
  }, [page]);

  if (error) return <p role="alert">{t('error')}</p>;
  if (!data) return <p>{t('loading')}</p>;
  if (data.items.length === 0) return <p>{t('auditoria.vacio')}</p>;
  const label = (a: string) => (t.has(`acciones.${a}`) ? t(`acciones.${a}`) : a);

  return (
    <div className="flex flex-col gap-3" data-testid="superadmin-audit">
      <ul className="flex flex-col gap-2">
        {data.items.map((e) => {
          const det = Object.entries(e.details ?? {})
            .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
            .join(' · ');
          return (
            <li key={e.id} className={`${card} flex flex-col gap-0.5 text-sm`}>
              <span className="flex flex-wrap justify-between gap-2">
                <strong>{label(e.action)}</strong>
                <span className="text-tinta-2">{fmtFecha(e.createdAt)}</span>
              </span>
              <span className="break-all text-tinta-2">
                {e.actorEmail ?? '—'}
                {e.targetType && ` → ${e.targetType} ${e.targetId ?? ''}`}
                {e.ip && ` · IP ${e.ip}`}
              </span>
              {det && <span className="break-words">{det}</span>}
            </li>
          );
        })}
      </ul>
      <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
    </div>
  );
}
