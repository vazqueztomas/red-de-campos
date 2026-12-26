'use client';

import { ActividadSchema, EmailSchema, PasswordSchema } from '@campos/shared/auth';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { paths, ROUTES } from '@/lib/routes';
import { registerRequest, safeNext, TERMS_VERSION } from './auth-api';
import { useAuth } from './auth-provider';
import { buttonCls, FormError, linkCls, TextField } from './fields';
import { useAuthError } from './use-auth-error';

type Errors = Partial<Record<'nombre' | 'email' | 'password' | 'actividad' | 'terms', string>>;

export function RegisterForm() {
  const t = useTranslations('auth');
  const authError = useAuthError();
  const router = useRouter();
  const { refresh } = useAuth();
  const rawNext = useSearchParams().get('next');
  const next = safeNext(rawNext);
  const actId = useId();
  const termsId = useId();
  const aggId = useId();
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [actividad, setActividad] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [aggregateDataOk, setAggregateDataOk] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function validate(): Errors {
    const e: Errors = {};
    if (!nombre.trim()) e.nombre = t('errors.required');
    if (!EmailSchema.safeParse(email).success) e.email = t('errors.email');
    if (!PasswordSchema.safeParse(password).success) e.password = t('errors.passwordShort');
    if (!ActividadSchema.safeParse(actividad).success) e.actividad = t('errors.actividad');
    if (!acceptTerms) e.terms = t('errors.terms');
    return e;
  }

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setBusy(true);
    try {
      await registerRequest({
        nombre: nombre.trim(),
        email: email.trim(),
        password,
        actividad: actividad as never,
        acceptTerms: true,
        aggregateDataOk,
      });
      await refresh();
      router.replace(next);
    } catch (err) {
      setFormError(authError(err));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-4"
      data-testid="register-form"
    >
      <FormError message={formError} />
      <TextField
        label={t('fields.nombre')}
        autoComplete="name"
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        error={errors.nombre}
      />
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
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
        hint={t('fields.passwordHint')}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={actId} className="text-base font-semibold">
          {t('actividad.label')}
        </label>
        <select
          id={actId}
          className="w-full min-h-14 rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 py-2 text-lg"
          value={actividad}
          onChange={(e) => setActividad(e.target.value)}
          aria-invalid={errors.actividad ? true : undefined}
        >
          <option value="">{t('actividad.placeholder')}</option>
          {ActividadSchema.options.map((a) => (
            <option key={a} value={a}>
              {t(`actividad.${a}`)}
            </option>
          ))}
        </select>
        {errors.actividad && (
          <p role="alert" className="text-base font-medium text-peligro">
            {errors.actividad}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex min-h-14 items-center gap-3">
          <input
            id={termsId}
            type="checkbox"
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
          />
          <label htmlFor={termsId} className="text-base">
            {t.rich('register.terms', {
              version: TERMS_VERSION,
              terms: (chunks) => (
                <Link href={ROUTES.terminos.pattern} className={linkCls} target="_blank">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href={ROUTES.privacidad.pattern} className={linkCls} target="_blank">
                  {chunks}
                </Link>
              ),
            })}
          </label>
        </div>
        {errors.terms && (
          <p role="alert" className="text-base font-medium text-peligro">
            {errors.terms}
          </p>
        )}
      </div>

      <div className="flex min-h-14 items-center gap-3">
        <input
          id={aggId}
          type="checkbox"
          checked={aggregateDataOk}
          onChange={(e) => setAggregateDataOk(e.target.checked)}
        />
        <label htmlFor={aggId} className="text-base">
          {t('register.aggregate')}
        </label>
      </div>

      <button type="submit" className={buttonCls} disabled={busy}>
        {busy ? t('register.submitting') : t('register.submit')}
      </button>
      <p className="text-base">
        {t('register.haveAccount')}{' '}
        <Link href={paths.login(rawNext ? next : undefined)} className={linkCls}>
          {t('register.loginLink')}
        </Link>
      </p>
    </form>
  );
}
