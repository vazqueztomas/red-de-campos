'use client';

import { CreateCultivoInput } from '@campos/shared/lotes';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { StickyActions } from '@/components/ui/sticky-actions';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { CargaGate } from './use-campo-carga';
import { campanaDefault, isFechaValida, parseNum } from './util';

const CULTIVOS = ['Soja', 'Maíz', 'Trigo', 'Girasol', 'Sorgo', 'Cebada', 'Alfalfa', 'Pastura'];

export function CultivoNuevo({ campoId, loteId }: { campoId: string; loteId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="datos" testId="cultivo-nuevo">
      {() => <CultivoFormulario campoId={campoId} loteId={loteId} />}
    </CargaGate>
  );
}

function CultivoFormulario({ campoId, loteId }: { campoId: string; loteId: string }) {
  const t = useTranslations('carga.cultivo');
  const tc = useTranslations('carga.comun');
  const [campana, setCampana] = useState(campanaDefault());
  const [cultivo, setCultivo] = useState('');
  const [siembra, setSiembra] = useState('');
  const [cosecha, setCosecha] = useState('');
  const [rinde, setRinde] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!/^\d{4}(\/\d{2})?$/.test(campana.trim())) return setError(t('errores.campana'));
    if (!cultivo.trim()) return setError(t('errores.cultivoVacio'));
    if (siembra && !isFechaValida(siembra)) return setError(t('errores.validation_error'));
    if (cosecha && !isFechaValida(cosecha)) return setError(t('errores.validation_error'));
    if (siembra && cosecha && cosecha < siembra) return setError(t('errores.cosechaAnterior'));
    const kg = parseNum(rinde);
    if (kg !== null && (Number.isNaN(kg) || kg < 0 || kg > 30000)) {
      return setError(t('errores.rinde'));
    }
    const parsed = CreateCultivoInput.safeParse({
      campana: campana.trim(),
      cultivo: cultivo.trim(),
      fechaSiembra: siembra || null,
      fechaCosecha: cosecha || null,
      rindeKgHa: kg,
    });
    if (!parsed.success) return setError(t('errores.validation_error'));

    setBusy(true);
    try {
      await api(`/lotes/${loteId}/cultivos`, { method: 'POST', body: parsed.data });
      setGuardado(true);
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setBusy(false);
    }
  }

  if (guardado) {
    return (
      <section className="space-y-3" data-testid="cultivo-guardado">
        <h1 className="text-2xl font-semibold">{t('titulo')}</h1>
        <p role="status">{t('guardado')}</p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={btnPrimary}
            onClick={() => {
              setGuardado(false);
              setCultivo('');
              setSiembra('');
              setCosecha('');
              setRinde('');
            }}
          >
            {t('cargarOtro')}
          </button>
          <Link href={paths.campoCompleta(campoId)} className={btnSecondary}>
            {tc('volver')}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 pb-28" noValidate>
      <h1 className="text-2xl font-semibold">{t('titulo')}</h1>
      <label className="block">
        <span className="text-sm font-semibold">{t('campana')}</span>
        <input className={inputCls} value={campana} onChange={(e) => setCampana(e.target.value)} />
        <span className="text-sm text-tinta-2">{t('campanaAyuda')}</span>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('cultivo')}</span>
        <input
          className={inputCls}
          list="cultivos-sugeridos"
          value={cultivo}
          maxLength={80}
          onChange={(e) => setCultivo(e.target.value)}
        />
        <datalist id="cultivos-sugeridos">
          {CULTIVOS.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('siembra')}</span>
        <input
          type="date"
          className={inputCls}
          value={siembra}
          onChange={(e) => setSiembra(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('cosecha')}</span>
        <input
          type="date"
          className={inputCls}
          value={cosecha}
          onChange={(e) => setCosecha(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('rinde')}</span>
        <input
          className={inputCls}
          inputMode="decimal"
          value={rinde}
          onChange={(e) => setRinde(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <StickyActions>
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy ? t('guardando') : t('guardar')}
        </button>
      </StickyActions>
    </form>
  );
}
