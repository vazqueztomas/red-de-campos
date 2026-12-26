'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { btnPrimario, Pantalla, Tarjeta } from '@/components/layout/pantalla';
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
      <Pantalla titulo={t('gestion.aceptar.title')} marca>
        <Tarjeta tono="aviso">
          <p role="alert" className="text-lg">
            {t('gestion.aceptar.missingToken')}
          </p>
        </Tarjeta>
      </Pantalla>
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
    <Pantalla titulo={t('gestion.aceptar.title')} marca data-testid="aceptar-invitacion">
      {result.kind === 'done' ? (
        <>
          <Tarjeta tono="cultivo">
            <p role="status" className="text-lg font-semibold">
              {t('gestion.aceptar.success', {
                campoName: result.campoName,
                role: t(`gestion.roles.${result.role}`).toLowerCase(),
              })}
            </p>
          </Tarjeta>
          <Link href={paths.campo(result.campoId)} className={btnPrimario}>
            {t('gestion.aceptar.goCampo')}
          </Link>
        </>
      ) : (
        <>
          <p className="text-lg">{t('gestion.aceptar.intro')}</p>
          {result.kind === 'error' && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded border-[1.5px] border-peligro bg-peligro-suave p-3 text-base text-peligro"
            >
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
            className={btnPrimario}
          >
            {result.kind === 'busy' ? t('gestion.aceptar.accepting') : t('gestion.aceptar.accept')}
          </button>
        </>
      )}
    </Pantalla>
  );
}
