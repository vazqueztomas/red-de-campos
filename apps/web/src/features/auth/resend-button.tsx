'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { resendVerificationRequest } from './auth-api';
import { useAuthError } from './use-auth-error';

/** Reenvío del email de verificación (requiere sesión). `ns` elige el juego de textos. */
export function ResendButton({ ns, className }: { ns: 'banner' | 'verify'; className?: string }) {
  const t = useTranslations(`auth.${ns}`);
  const authError = useAuthError();
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setState('busy');
    setError(null);
    try {
      await resendVerificationRequest();
      setState('sent');
    } catch (e) {
      setError(authError(e));
      setState('idle');
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={className ?? 'underline'}
        onClick={onClick}
        disabled={state === 'busy'}
      >
        {state === 'busy' ? t('resending') : t('resend')}
      </button>
      {state === 'sent' && <span role="status">{t('resent')}</span>}
      {error && <span role="alert">{error}</span>}
    </span>
  );
}
