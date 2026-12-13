'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { reloadAs, type SaUserDetail, superAdminApi } from './client';
import { btnDanger, btnPrimary, btnSecondary, card, fmtDia, fmtFecha, input } from './shell';

export function SuperAdminUserDetail({ id }: { id: string }) {
  const t = useTranslations('superadmin');
  const [u, setU] = useState<SaUserDetail | null>(null);
  const [error, setError] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    superAdminApi
      .user(id)
      .then(setU)
      .catch(() => setError(true));
  }, [id]);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice(t('usuario.hecho'));
      after?.();
    } catch (e) {
      setNotice(errorMessage(t, 'errors', e, 'actionError'));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p role="alert">{t('error')}</p>;
  if (!u) return <p>{t('loading')}</p>;

  return (
    <div className="flex flex-col gap-4" data-testid="superadmin-user">
      <Link href={paths.superadminUsuarios()} className="text-sm underline">
        {t('usuario.volver')}
      </Link>
      <section className={`${card} flex flex-col gap-2`}>
        <h2 className="text-xl font-bold">{u.nombre}</h2>
        <p className="break-all">{u.email}</p>
        {u.suspendedAt && (
          <p className="rounded bg-peligro-suave p-2 text-sm font-semibold text-peligro">
            {t('usuario.suspendidaDesde', {
              fecha: fmtDia(u.suspendedAt),
              motivo: u.suspendedReason ?? '—',
            })}
          </p>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-tinta-2">{t('usuario.telefono')}</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <span data-testid="user-phone">{phone ?? u.telefono ?? t('usuario.sinTelefono')}</span>
            {u.tieneTelefono && phone === null && (
              <button
                type="button"
                className="underline"
                onClick={() =>
                  void superAdminApi.revealUserPhone(u.id).then((r) => setPhone(r.telefono ?? ''))
                }
                title={t('usuario.revelarNota')}
              >
                {t('usuario.revelar')}
              </button>
            )}
          </dd>
          <dt className="text-tinta-2">{t('usuario.actividad')}</dt>
          <dd>{u.actividad}</dd>
          <dt className="text-tinta-2">{t('usuario.empresa')}</dt>
          <dd>{u.empresa ?? '—'}</dd>
          <dt className="text-tinta-2">{t('usuario.alta')}</dt>
          <dd>{fmtFecha(u.createdAt)}</dd>
          <dt className="text-tinta-2">{t('usuario.ultimoIngreso')}</dt>
          <dd>{fmtFecha(u.ultimoIngreso)}</dd>
          <dt className="text-tinta-2">{t('usuario.sesiones')}</dt>
          <dd>{u.sesionesActivas}</dd>
        </dl>
        <p className="text-xs text-tinta-2">{t('usuario.revelarNota')}</p>
      </section>

      <section className={`${card} flex flex-col gap-2`}>
        <h3 className="font-semibold">{t('usuario.camposTitle')}</h3>
        {u.campos.length === 0 ? (
          <p className="text-sm">{t('usuario.camposVacio')}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {u.campos.map((c) => (
              <li key={c.id}>
                <strong>{c.name}</strong> · {c.role}
                {c.expiresAt && ` · ${t('usuario.vence', { fecha: fmtDia(c.expiresAt) })}`}
                {c.hidden && ` · ${t('campos.oculto')}`}
              </li>
            ))}
          </ul>
        )}
        <h3 className="font-semibold">{t('usuario.solicitudesTitle')}</h3>
        <p className="text-sm">
          {Object.entries(u.solicitudes)
            .map(([k, n]) => `${k}: ${n}`)
            .join(' · ') || '—'}
        </p>
      </section>

      <section className={`${card} flex flex-col gap-2`}>
        <h3 className="font-semibold">{t('usuario.eventosTitle')}</h3>
        {u.eventosRecientes.length === 0 ? (
          <p className="text-sm">{t('usuario.eventosVacio')}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {u.eventosRecientes.map((e) => (
              <li key={`${e.createdAt}-${e.type}-${e.campoName ?? ''}`}>
                <span className="text-tinta-2">{fmtFecha(e.createdAt)}</span> · {e.type}
                {e.campoName && ` · ${e.campoName}`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${card} flex flex-col gap-3`}>
        <h3 className="font-semibold">{t('usuario.acciones')}</h3>
        {!u.suspendedAt && (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              className={btnPrimary}
              disabled={busy}
              data-testid="impersonate"
              onClick={() =>
                void run(
                  () => superAdminApi.impersonate(u.id),
                  () => void reloadAs(paths.home()),
                )
              }
            >
              {t('usuario.verComo')}
            </button>
            <p className="text-xs text-tinta-2">{t('usuario.verComoNota')}</p>
          </div>
        )}
        {u.suspendedAt ? (
          <button
            type="button"
            className={btnSecondary}
            disabled={busy}
            onClick={() => void run(() => superAdminApi.unsuspend(u.id), load)}
          >
            {t('usuario.reactivar')}
          </button>
        ) : (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!window.confirm(t('usuario.suspenderConfirm'))) return;
              void run(() => superAdminApi.suspend(u.id, motivo), load);
            }}
          >
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('usuario.motivo')}
              <input
                required
                minLength={3}
                maxLength={500}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className={input}
              />
            </label>
            <button type="submit" className={btnDanger} disabled={busy}>
              {t('usuario.suspender')}
            </button>
          </form>
        )}
        {notice && <p role="status">{notice}</p>}
      </section>
    </div>
  );
}
