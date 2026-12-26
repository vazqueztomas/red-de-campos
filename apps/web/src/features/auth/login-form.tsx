'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useEmailEnabled } from '@/lib/app-config';
import { paths, ROUTES } from '@/lib/routes';
import { loginRequest, safeNext } from './auth-api';
import { useAuth } from './auth-provider';
import { buttonCls, FormError, linkCls, TextField } from './fields';
import { useAuthError } from './use-auth-error';

export function LoginForm() {
  const emailEnabled = useEmailEnabled();
  const t = useTranslations('auth');
  const authError = useAuthError();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const { refresh } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setFormError(null);
    const e: typeof errors = {};
    if (!email.trim()) e.email = t('errors.required');
    if (!password) e.password = t('errors.required');
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    try {
      await loginRequest({ email: email.trim(), password });
      await refresh();
      router.replace(next);
    } catch (err) {
      setFormError(authError(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" data-testid="login-form">
      <FormError message={formError} />
      <TextField
        label={t('fields.email')}
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <TextField
        label={t('fields.password')}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
      />
      <button type="submit" className={buttonCls} disabled={busy}>
        {busy ? t('login.submitting') : t('login.submit')}
      </button>
      <p className="flex flex-col gap-1 text-base">
        {emailEnabled && (
          <Link href={ROUTES.recuperar.pattern} className={linkCls}>
            {t('login.forgot')}
          </Link>
        )}
        <span>
          {t('login.noAccount')}{' '}
          <Link href={next !== '/' ? paths.registro(next) : paths.registro()} className={linkCls}>
            {t('login.registerLink')}
          </Link>
        </span>
      </p>
    </form>
  );
}
