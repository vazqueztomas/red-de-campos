'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { accesosApi } from './client';

type Result =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'done'; campoId: string; campoName: string; role: string }
  | { kind: 'error'; code: string; text: string };

export function AceptarInvitacion() {
  const t = useTranslations('acceso');
  const token = useSearchParams().get('token');
  const [result, setResult] = useState<Result>({ kind: 'idle' });

  if (!token) {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold">{t('gestion.aceptar.title')}</h1>
        <p role="alert" className="mt-3">
          {t('gestion.aceptar.missingToken')}
        </p>
      </main>
    );
  }

  const accept = async () => {
    setResult({ kind: 'busy' });
    try {
      const res = await accesosApi.acceptInvitation(token);
      setResult({ kind: 'done', ...res });
    } catch (e) {
      setResult({
        kind: 'error',
        code: e instanceof ApiError ? e.code : 'unknown_error',
        text: errorMessage(t, 'gestion.errors', e, 'gestion.genericError'),
      });
    }
  };

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6" data-testid="aceptar-invitacion">
      <h1 className="text-xl font-semibold">{t('gestion.aceptar.title')}</h1>
      {result.kind === 'done' ? (
        <>
          <p role="status">
            {t('gestion.aceptar.success', {
              campoName: result.campoName,
              role: t(`gestion.roles.${result.role}`).toLowerCase(),
            })}
          </p>
          <Link href={paths.campo(result.campoId)} className="underline">
            {t('gestion.aceptar.goCampo')}
          </Link>
        </>
      ) : (
        <>
          <p>{t('gestion.aceptar.intro')}</p>
          {result.kind === 'error' && (
            <div role="alert" className="flex flex-col gap-2 text-peligro">
              <p>{result.text}</p>
              {result.code === 'invitation_email_mismatch' && (
                <Link
                  href={paths.login(`/invitaciones/aceptar?token=${encodeURIComponent(token)}`)}
                  className="underline"
                >
                  {t('gestion.aceptar.otherAccount')}
                </Link>
              )}
              {result.code === 'email_not_verified' && (
                <Link href="/verificar-email" className="underline">
                  {t('gestion.aceptar.verifyEmail')}
                </Link>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={accept}
            disabled={result.kind === 'busy'}
            className="self-start inline-flex min-h-12 items-center justify-center rounded bg-cultivo px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            {result.kind === 'busy' ? t('gestion.aceptar.accepting') : t('gestion.aceptar.accept')}
          </button>
        </>
      )}
    </main>
  );
}
