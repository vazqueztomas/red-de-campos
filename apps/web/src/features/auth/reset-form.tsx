'use client';

import { PasswordSchema } from '@campos/shared/auth';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { paths, ROUTES } from '@/lib/routes';
import { resetPasswordRequest } from './auth-api';
import { buttonCls, FormError, linkCls, TextField } from './fields';
import { useAuthError } from './use-auth-error';

export function ResetForm() {
  const t = useTranslations('auth');
  const authError = useAuthError();
  const token = useSearchParams().get('token');
  const [password, setPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert">{t('reset.missingToken')}</p>
        <Link href={ROUTES.recuperar.pattern} className={linkCls}>
          {t('reset.requestNew')}
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4" data-testid="reset-done">
        <p role="status">{t('reset.done')}</p>
        <Link href={paths.login()} className={linkCls}>
          {t('reset.goLogin')}
        </Link>
      </div>
    );
  }

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setFormError(null);
    if (!PasswordSchema.safeParse(password).success) return setPwError(t('errors.passwordShort'));
    setPwError(null);
    setBusy(true);
    try {
      await resetPasswordRequest({ token: token as string, password });
      setDone(true);
    } catch (err) {
      setFormError(authError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      <TextField
        label={t('fields.newPassword')}
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={pwError}
        hint={t('fields.passwordHint')}
      />
      <button type="submit" className={buttonCls} disabled={busy}>
        {busy ? t('reset.submitting') : t('reset.submit')}
      </button>
    </form>
  );
}
