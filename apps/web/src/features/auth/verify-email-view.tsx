'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { paths } from '@/lib/routes';
import { verifyEmailRequest } from './auth-api';
import { useAuth } from './auth-provider';
import { linkCls } from './fields';
import { ResendButton } from './resend-button';
import { useAuthError } from './use-auth-error';

type State = { kind: 'working' } | { kind: 'done' } | { kind: 'error'; message: string };

export function VerifyEmailView() {
  const t = useTranslations('auth.verify');
  const authError = useAuthError();
  const token = useSearchParams().get('token');
  const { status, refresh } = useAuth();
  const [state, setState] = useState<State>({ kind: 'working' });
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // el token es de un solo uso: no consumirlo dos veces (StrictMode)
    verifyEmailRequest(token)
      .then(async () => {
        setState({ kind: 'done' });
        await refresh();
      })
      .catch((e) => setState({ kind: 'error', message: authError(e) }));
  }, [token, refresh, authError]);

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <p>{t('missingToken')}</p>
        {status === 'authenticated' ? (
          <ResendButton ns="verify" />
        ) : status === 'anonymous' ? (
          <Link href={paths.login('/verificar-email')} className={linkCls}>
            {t('loginToResend')}
          </Link>
        ) : null}
      </div>
    );
  }

  if (state.kind === 'working') return <p role="status">{t('working')}</p>;

  if (state.kind === 'done') {
    return (
      <div className="flex flex-col gap-4" data-testid="verify-done">
        <p role="status">{t('done')}</p>
        <Link href={status === 'authenticated' ? paths.home() : paths.login()} className={linkCls}>
          {status === 'authenticated' ? t('goHome') : t('goLogin')}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4" data-testid="verify-error">
      <p role="alert">{state.message || t('invalid')}</p>
      {status === 'authenticated' ? (
        <ResendButton ns="verify" />
      ) : (
        <Link href={paths.login('/verificar-email')} className={linkCls}>
          {t('loginToResend')}
        </Link>
      )}
    </div>
  );
}
