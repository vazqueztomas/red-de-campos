'use client';

import type { InviteLinkPreview, InviteLinkStatus } from '@campos/shared/invite-links';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { ApiError } from '@/lib/api';
import { paths } from '@/lib/routes';
import { invitarApi } from './client';

const bigBtn =
  'inline-flex min-h-14 w-full items-center justify-center rounded px-5 py-3 text-lg font-semibold disabled:opacity-50';

type Closed = Exclude<InviteLinkStatus, 'valid'> | 'error';

const CODE_TO_STATE: Record<string, Closed> = {
  invite_link_expired: 'expired',
  invite_link_used: 'used',
  invite_link_revoked: 'revoked',
  invite_link_not_found: 'not_found',
};

/** Ruta de vuelta tras crear la cuenta o entrar: vuelve acá y entra sola al campo. */
export const returnPath = (token: string) => `${paths.invitacion(token)}?entrar=1`;

/**
 * `/i/[token]`: lo que ve quien abre el link de invitación. Dice quién lo invita, a qué campo y
 * qué va a poder hacer; después, el camino más corto: crear cuenta (o entrar) y caer en el campo.
 */
export function InvitacionScreen({ token }: { token: string }) {
  const t = useTranslations('invitar.invitado');
  const tr = useTranslations('invitar.roles');
  const router = useRouter();
  const auto = useSearchParams().get('entrar') === '1';
  const { status: authStatus, user } = useAuth();
  const [preview, setPreview] = useState<InviteLinkPreview | null>(null);
  const [closed, setClosed] = useState<Closed | null>(null);
  const [busy, setBusy] = useState(false);
  const autoTried = useRef(false);

  const load = useCallback(async () => {
    setClosed(null);
    try {
      const p = await invitarApi.preview(token);
      setPreview(p);
      if (p.status !== 'valid') setClosed(p.status);
    } catch {
      setClosed('error');
    }
  }, [token]);

  useEffect(() => {
    if (authStatus === 'loading') return;
    void load();
  }, [authStatus, load]);

  const goCampo = useCallback(
    (campoId: string) => router.replace(`${paths.campoCompleta(campoId)}?bienvenida=1`),
    [router],
  );

  const accept = useCallback(async () => {
    setBusy(true);
    try {
      const res = await invitarApi.accept(token);
      goCampo(res.campoId);
    } catch (e) {
      setBusy(false);
      setClosed(e instanceof ApiError ? (CODE_TO_STATE[e.code] ?? 'error') : 'error');
    }
  }, [token, goCampo]);

  // Volvió de crear la cuenta o de entrar: entra directo, sin otro toque.
  useEffect(() => {
    if (!auto || autoTried.current || authStatus !== 'authenticated' || preview?.status !== 'valid')
      return;
    autoTried.current = true;
    if (preview.alreadyMember && preview.campoId) goCampo(preview.campoId);
    else void accept();
  }, [auto, authStatus, preview, accept, goCampo]);

  const inviter = preview?.invitadoPorNombre || t('someone');

  if (!preview && !closed) {
    return (
      <main className="mx-auto max-w-md p-6">
        <p role="status" className="text-lg">
          {t('loading')}
        </p>
      </main>
    );
  }

  if (closed) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6" data-testid="invitacion-cerrada">
        <h1 className="text-2xl font-semibold">{t(`states.${closed}.title`)}</h1>
        {preview?.campo && <p className="text-lg">{preview.campo.name}</p>}
        <p role="alert" className="text-lg">
          {t(`states.${closed}.body`, { inviter })}
        </p>
        {closed === 'error' && (
          <button type="button" className={`${bigBtn} bg-cultivo text-white`} onClick={load}>
            {t('retry')}
          </button>
        )}
        <Link href={paths.home()} className="min-h-12 text-base underline">
          {t('home')}
        </Link>
      </main>
    );
  }

  const p = preview!;
  const campo = p.campo!;
  const lugar = [campo.localidad, campo.area2Name, campo.area1Name]
    .filter((x, i, a) => x && a.indexOf(x) === i)
    .join(', ');
  const role = p.role!;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 p-6" data-testid="invitacion">
      <p className="text-base font-semibold uppercase tracking-wide text-cultivo">{t('kicker')}</p>
      <h1 className="text-2xl font-semibold leading-tight">
        {p.invitadoPorNombre
          ? t('title', { inviter: p.invitadoPorNombre, campo: campo.name })
          : t('titleNoInviter', { campo: campo.name })}
      </h1>
      {lugar && <p className="text-lg">{t('where', { lugar })}</p>}
      <div className="rounded border-2 border-cultivo bg-cultivo-suave p-4">
        <p className="text-base font-semibold">{t('canDo')}</p>
        <p className="text-xl font-semibold">{tr(`${role}.title`)}</p>
        <p className="text-lg">{tr(`${role}.desc`)}</p>
        <p className="mt-2 text-base text-tinta-2">
          {p.accessDays ? t('accessFor', { days: p.accessDays }) : t('accessForever')}
        </p>
      </div>

      {p.alreadyMember && p.campoId ? (
        <>
          <p role="status" className="text-lg">
            {t('already')}
          </p>
          <Link href={paths.campoCompleta(p.campoId)} className={`${bigBtn} bg-cultivo text-white`}>
            {t('goCampo')}
          </Link>
        </>
      ) : authStatus === 'authenticated' ? (
        <>
          <button
            type="button"
            className={`${bigBtn} bg-cultivo text-white`}
            disabled={busy}
            onClick={accept}
          >
            {busy ? t('accepting') : t('accept')}
          </button>
          <p className="text-base">{t('loggedAs', { nombre: user?.nombre ?? '' })}</p>
          <Link href={paths.login(returnPath(token))} className="min-h-12 text-base underline">
            {t('notYou')}
          </Link>
        </>
      ) : (
        <>
          <Link
            href={paths.registro(returnPath(token))}
            className={`${bigBtn} bg-cultivo text-white`}
          >
            {t('register')}
          </Link>
          <p className="-mt-3 text-base text-tinta-2">{t('registerHint')}</p>
          <Link
            href={paths.login(returnPath(token))}
            className={`${bigBtn} border-[1.5px] border-linea-fuerte bg-superficie text-tinta`}
          >
            {t('login')}
          </Link>
        </>
      )}
    </main>
  );
}
