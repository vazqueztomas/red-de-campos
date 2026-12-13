'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { paths } from '@/lib/routes';
import { type Paged, type SaUser, superAdminApi } from './client';
import { btnSecondary, card, fmtDia, input } from './shell';

export function Pager({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (p: number) => void;
}) {
  const t = useTranslations('superadmin.usuarios');
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <button
        type="button"
        className={btnSecondary}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        {t('anterior')}
      </button>
      <span>{t('pagina', { page, pages })}</span>
      <button
        type="button"
        className={btnSecondary}
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        {t('siguiente')}
      </button>
    </div>
  );
}

/** Búsqueda con espera corta para no pedir en cada tecla. */
export function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function SuperAdminUsers() {
  const t = useTranslations('superadmin');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<SaUser> | null>(null);
  const [error, setError] = useState(false);
  const dq = useDebounced(q);

  useEffect(() => {
    let alive = true;
    superAdminApi
      .users(dq, page)
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [dq, page]);

  return (
    <div className="flex flex-col gap-3" data-testid="superadmin-users">
      <input
        type="search"
        aria-label={t('usuarios.buscar')}
        placeholder={t('usuarios.buscar')}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
        className={input}
      />
      {error && <p role="alert">{t('error')}</p>}
      {!data && !error && <p>{t('loading')}</p>}
      {data && (
        <>
          <p className="text-sm text-tinta-2">{t('usuarios.total', { n: data.total })}</p>
          {data.items.length === 0 ? (
            <p>{t('usuarios.vacio')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.items.map((u) => (
                <li key={u.id}>
                  <Link
                    href={paths.superadminUsuario(u.id)}
                    className={`${card} flex flex-col gap-1 hover:border-tinta`}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <strong>{u.nombre}</strong>
                      {u.suspendedAt && (
                        <span className="rounded bg-peligro-suave px-2 text-xs font-bold text-peligro">
                          {t('usuarios.suspendida')}
                        </span>
                      )}
                      {u.isAdmin && (
                        <span className="rounded bg-crema px-2 text-xs font-bold">
                          {t('usuarios.admin')}
                        </span>
                      )}
                      {!u.emailVerified && (
                        <span className="text-xs text-tinta-2">{t('usuarios.sinVerificar')}</span>
                      )}
                    </span>
                    <span className="break-all text-sm">{u.email}</span>
                    <span className="text-xs text-tinta-2">
                      {u.actividad} · {t('usuarios.campos', { n: u.camposResponsable })} ·{' '}
                      {t('usuarios.creada', { fecha: fmtDia(u.createdAt) })} ·{' '}
                      {t('usuarios.ultima', {
                        fecha: u.ultimaActividad ? fmtDia(u.ultimaActividad) : t('usuarios.nunca'),
                      })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        </>
      )}
    </div>
  );
}
