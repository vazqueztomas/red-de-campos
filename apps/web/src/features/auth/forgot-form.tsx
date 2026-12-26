'use client';

import { EmailSchema } from '@campos/shared/auth';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useEmailEnabled } from '@/lib/app-config';
import { paths } from '@/lib/routes';
import { forgotPasswordRequest } from './auth-api';
import { buttonCls, FormError, linkCls, TextField } from './fields';
import { useAuthError } from './use-auth-error';

export function ForgotForm() {
  const t = useTranslations('auth');
  const authError = useAuthError();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const emailEnabled = useEmailEnabled();

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setFormError(null);
    if (!EmailSchema.safeParse(email).success) return setEmailError(t('errors.email'));
    setEmailError(null);
    setBusy(true);
    try {
      await forgotPasswordRequest({ email: email.trim() });
      setSent(true);
    } catch (err) {
      setFormError(authError(err));
    } finally {
      setBusy(false);
    }
  }

  if (!emailEnabled) {
    return (
      <div className="flex flex-col gap-4" data-testid="forgot-disabled">
        <p role="status">{t('forgot.disabled')}</p>
        <Link href={paths.login()} className={linkCls}>
          {t('forgot.back')}
        </Link>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4" data-testid="forgot-sent">
        <p role="status">{t('forgot.sent')}</p>
        <Link href={paths.login()} className={linkCls}>
          {t('forgot.back')}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-base text-tinta-2">{t('forgot.intro')}</p>
      <FormError message={formError} />
      <TextField
        label={t('fields.email')}
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={emailError}
      />
      <button type="submit" className={buttonCls} disabled={busy}>
        {busy ? t('forgot.submitting') : t('forgot.submit')}
      </button>
    </form>
  );
}
