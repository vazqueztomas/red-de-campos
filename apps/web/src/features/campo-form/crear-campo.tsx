'use client';

import type { FullCampo, PublicCampo } from '@campos/shared/campos';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { ApiError, api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { DatosFields } from './datos-fields';
import { DuplicadosPanel } from './duplicados-panel';
import { EmailNoVerificado } from './email-no-verificado';
import { errorKey } from './error-message';
import {
  buildCreateInput,
  type CampoFormState,
  EMPTY_FORM,
  type FormErrors,
  validateDatos,
  validateUbicacion,
} from './form-state';
import { OpcionesFields } from './opciones-fields';
import { UbicacionPicker } from './ubicacion-picker';
import { btnPrimary, btnSecondary } from './ui';

type Step = 'mapa' | 'datos' | 'duplicados' | 'opciones';

export function CrearCampo() {
  const t = useTranslations('campo.crear');
  const router = useRouter();
  const { user } = useAuth();
  const [step, setStep] = useState<Step>('mapa');
  const [state, setState] = useState<CampoFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [duplicates, setDuplicates] = useState<PublicCampo[]>([]);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notVerified, setNotVerified] = useState(false);

  const unverified = user?.emailVerifiedAt === null || notVerified;
  const steps: Step[] =
    duplicates.length > 0
      ? ['mapa', 'datos', 'duplicados', 'opciones']
      : ['mapa', 'datos', 'opciones'];
  const idx = steps.indexOf(step);

  function patch(p: Partial<CampoFormState>) {
    setState((s) => ({ ...s, ...p }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(p)) delete next[k as keyof CampoFormState];
      return next;
    });
  }

  function back() {
    setSubmitError(null);
    if (step === 'opciones') setStep(duplicates.length > 0 ? 'duplicados' : 'datos');
    else if (step === 'duplicados') setStep('datos');
    else if (step === 'datos') setStep('mapa');
  }

  function next() {
    if (step === 'mapa') {
      const e = validateUbicacion(state);
      setErrors(e);
      if (Object.keys(e).length === 0) setStep('datos');
    } else if (step === 'datos') {
      const e = validateDatos(state);
      setErrors(e);
      if (Object.keys(e).length === 0) void checkDuplicates();
    } else if (step === 'duplicados') {
      setStep('opciones');
    }
  }

  async function checkDuplicates() {
    setBusy(true);
    try {
      const r = await api<{ duplicates: PublicCampo[] }>('/campos/check-duplicates', {
        method: 'POST',
        body: { name: state.name.trim(), location: state.location },
      });
      setDuplicates(r.duplicates);
      setStep(r.duplicates.length > 0 ? 'duplicados' : 'opciones');
    } catch {
      // Si el chequeo falla no se bloquea la creación: el API valida igual.
      setDuplicates([]);
      setStep('opciones');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    setSubmitError(null);
    try {
      const campo = await api<FullCampo>('/campos', {
        method: 'POST',
        body: buildCreateInput(state),
      });
      router.push(paths.campo(campo.id));
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && e.code === 'email_not_verified') {
        setNotVerified(true);
      } else {
        setSubmitError(errorKey(e));
      }
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4" data-testid="crear-campo">
      <h1 className="text-2xl leading-tight">{t('titulo')}</h1>
      {unverified && <EmailNoVerificado />}
      <p className="text-sm text-tinta-2" aria-live="polite">
        {t('pasoDe', { actual: idx + 1, total: steps.length, nombre: t(`pasos.${step}`) })}
      </p>

      {step === 'mapa' && (
        <UbicacionPicker
          value={state.location}
          nombre={state.name}
          onChange={(location) => patch({ location })}
          error={errors.location ? t(`errores.${errors.location}`) : undefined}
        />
      )}
      {step === 'datos' && <DatosFields state={state} errors={errors} onChange={patch} />}
      {step === 'duplicados' && <DuplicadosPanel duplicates={duplicates} />}
      {step === 'opciones' && <OpcionesFields state={state} onChange={patch} />}

      {submitError && (
        <p role="alert" className="text-peligro">
          {t(`errores.${submitError}`)}
        </p>
      )}

      <div className="flex justify-between gap-3">
        <button
          type="button"
          className={btnSecondary}
          onClick={back}
          disabled={step === 'mapa' || busy}
        >
          {t('atras')}
        </button>
        {step === 'opciones' ? (
          <button
            type="button"
            className={btnPrimary}
            onClick={() => void submit()}
            disabled={busy}
          >
            {busy ? t('guardando') : t('crear')}
          </button>
        ) : (
          <button type="button" className={btnPrimary} onClick={next} disabled={busy}>
            {step === 'duplicados' ? t('duplicados.ninguno') : t('continuar')}
          </button>
        )}
      </div>
    </main>
  );
}
