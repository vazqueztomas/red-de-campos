'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Pantalla } from '@/components/layout/pantalla';
import { ApiError } from '@/lib/api';
import { paths } from '@/lib/routes';
import { superAdminApi } from './client';

type State =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'locked' }
  | { kind: 'error' }
  | { kind: 'ready'; email: string };

export const btn =
  'inline-flex min-h-12 items-center justify-center rounded border-[1.5px] px-4 py-2 font-semibold disabled:opacity-50';
export const btnPrimary = `${btn} border-cultivo bg-cultivo text-white hover:bg-cultivo-oscuro`;
export const btnSecondary = `${btn} border-linea-fuerte bg-superficie`;
export const btnDanger = `${btn} border-peligro bg-peligro text-white`;
export const card = 'rounded border-[1.5px] border-linea-fuerte bg-superficie p-4';
export const input =
  'min-h-12 w-full rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 text-base';

const NAV = [
  ['dashboard', paths.superadmin()],
  ['usuarios', paths.superadminUsuarios()],
  ['campos', paths.superadminCampos()],
  ['moderacion', paths.superadminModeracion()],
  ['opiniones', paths.superadminOpiniones()],
  ['auditoria', paths.superadminAuditoria()],
  ['sistema', paths.superadminSistema()],
] as const;

function UnlockForm({ onUnlocked }: { onUnlocked: (email: string) => void }) {
  const t = useTranslations('superadmin.locked');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onUnlocked((await superAdminApi.unlock(key)).email);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t('tooMany') : t('invalid'));
      setBusy(false);
    }
  };
  return (
    <Pantalla titulo={t('title')} intro={t('text')} marca data-testid="superadmin-locked">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 font-semibold">
          {t('label')}
          <input
            type="password"
            autoComplete="off"
            required
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className={input}
          />
        </label>
        <button type="submit" className={btnPrimary} disabled={busy}>
          {t('submit')}
        </button>
      </form>
      {error && (
        <p role="alert" className="text-base font-medium text-peligro">
          {error}
        </p>
      )}
    </Pantalla>
  );
}

/**
 * Marco del área /admin: pregunta a la API si la cuenta es super admin. Para cualquier otra
 * persona (404) la página "no existe"; si falta la clave, pide la clave.
 */
export function SuperAdminShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('superadmin');
  const pathname = usePathname();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    superAdminApi
      .session()
      .then((s) => setState({ kind: 'ready', email: s.email }))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) setState({ kind: 'unavailable' });
        else if (e instanceof ApiError && e.code === 'superadmin_locked')
          setState({ kind: 'locked' });
        else setState({ kind: 'error' });
      });
  }, []);

  if (state.kind === 'loading')
    return (
      <main className="mx-auto max-w-5xl p-4 text-lg" role="status">
        {t('loading')}
      </main>
    );
  if (state.kind === 'unavailable')
    return (
      <main className="mx-auto max-w-5xl p-4 text-lg" data-testid="superadmin-unavailable">
        {t('unavailable')}
      </main>
    );
  if (state.kind === 'locked')
    return <UnlockForm onUnlocked={(email) => setState({ kind: 'ready', email })} />;
  if (state.kind === 'error')
    return (
      <main className="mx-auto max-w-5xl p-4 text-lg text-peligro" role="alert">
        {t('error')}
      </main>
    );

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4" data-testid="superadmin">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl leading-tight">{t('title')}</h1>
        <p className="text-base text-tinta-2">{t('operador', { email: state.email })}</p>
        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 text-base font-semibold">
          {NAV.map(([key, href]) => {
            const active =
              href === paths.superadmin() ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={key}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-12 shrink-0 items-center rounded border-[1.5px] px-4 ${
                  active
                    ? 'border-cultivo bg-cultivo text-white'
                    : 'border-linea-fuerte bg-superficie'
                }`}
              >
                {t(`nav.${key}`)}
              </Link>
            );
          })}
        </nav>
      </header>
      {children}
    </main>
  );
}

export const fmtFecha = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat('es-AR', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(new Date(iso))
    : '—';

export const fmtDia = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat('es-AR', {
        dateStyle: 'medium',
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(new Date(iso))
    : '—';
