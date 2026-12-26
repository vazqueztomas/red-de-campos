'use client';

import type { FullCampo } from '@campos/shared/campos';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { DatosFields } from './datos-fields';
import { errorKey } from './error-message';
import {
  buildUpdateInput,
  type CampoFormState,
  type FormErrors,
  formFromCampo,
  validateDatos,
  validateUbicacion,
} from './form-state';
import { OpcionesFields } from './opciones-fields';
import { UbicacionPicker } from './ubicacion-picker';
import { btnPrimary, btnSecondary } from './ui';

type Loaded = FullCampo & { access: string };

export function EditarCampo({ id }: { id: string }) {
  const t = useTranslations('campo.crear');
  const router = useRouter();
  const [campo, setCampo] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [original, setOriginal] = useState<CampoFormState | null>(null);
  const [state, setState] = useState<CampoFormState | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<Loaded>(`/campos/${id}`)
      .then((c) => {
        if (!alive) return;
        setCampo(c);
        if (c.access === 'responsable') {
          const f = formFromCampo(c);
          setOriginal(f);
          setState(f);
        }
      })
      .catch(
        (e) => alive && setLoadError(errorKey(e) === 'network_error' ? 'network_error' : 'cargar'),
      );
    return () => {
      alive = false;
    };
  }, [id]);

  if (loadError) {
    return (
      <p role="alert" className="p-6 text-peligro">
        {t(`errores.${loadError}`)}
      </p>
    );
  }
  if (!campo) {
    return (
      <p role="status" className="p-6">
        {t('editar.cargando')}
      </p>
    );
  }
  if (campo.access !== 'responsable' || !state || !original) {
    return (
      <main className="space-y-3 p-6" data-testid="editar-prohibido">
        <p role="alert">{t('editar.soloResponsable')}</p>
        <Link href={paths.campoCompleta(id)} className="underline">
          {t('editar.volver')}
        </Link>
      </main>
    );
  }

  function patch(p: Partial<CampoFormState>) {
    setState((s) => (s ? { ...s, ...p } : s));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(p)) delete next[k as keyof CampoFormState];
      return next;
    });
  }

  async function submit() {
    if (!state || !original) return;
    const e = { ...validateUbicacion(state), ...validateDatos(state, { editing: true }) };
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    const body = buildUpdateInput(original, state);
    if (Object.keys(body).length === 0) {
      router.push(paths.campoCompleta(id));
      return;
    }
    setBusy(true);
    setSubmitError(null);
    try {
      await api<FullCampo>(`/campos/${id}`, { method: 'PATCH', body });
      router.push(paths.campoCompleta(id));
    } catch (err) {
      setSubmitError(
        err instanceof ApiError && err.status === 403 ? 'soloResponsable' : errorKey(err),
      );
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-8 p-4" data-testid="editar-campo">
      <h1 className="text-2xl leading-tight">{t('editarTitulo')}</h1>
      <UbicacionPicker
        value={state.location}
        nombre={state.name}
        onChange={(location) => patch({ location })}
        error={errors.location ? t(`errores.${errors.location}`) : undefined}
      />
      <DatosFields state={state} errors={errors} lockCountry onChange={patch} />
      <OpcionesFields state={state} onChange={patch} />

      {submitError && (
        <p role="alert" className="text-peligro">
          {submitError === 'soloResponsable'
            ? t('editar.soloResponsable')
            : t(`errores.${submitError}`)}
        </p>
      )}
      <div className="flex justify-between gap-3">
        <Link href={paths.campoCompleta(id)} className={btnSecondary}>
          {t('cancelar')}
        </Link>
        <button type="button" className={btnPrimary} onClick={() => void submit()} disabled={busy}>
          {busy ? t('guardando') : t('guardar')}
        </button>
      </div>
    </main>
  );
}
