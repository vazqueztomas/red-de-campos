'use client';

import { useTranslations } from 'next-intl';
import type { CampoFormState } from './form-state';

interface Props {
  state: CampoFormState;
  onChange: (patch: Partial<CampoFormState>) => void;
}

export function OpcionesFields({ state, onChange }: Props) {
  const t = useTranslations('campo.crear.opciones');
  return (
    <section className="space-y-5">
      <h2 className="text-lg font-semibold">{t('titulo')}</h2>
      <fieldset className="space-y-3">
        <legend className="font-medium">{t('modo')}</legend>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="modo"
            checked={!state.modoLotes}
            onChange={() => onChange({ modoLotes: false })}
          />
          <span>
            <span className="block font-medium">{t('simple')}</span>
            <span className="block text-sm text-tinta-2">{t('simpleAyuda')}</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="modo"
            checked={state.modoLotes}
            onChange={() => onChange({ modoLotes: true })}
          />
          <span>
            <span className="block font-medium">{t('lotes')}</span>
            <span className="block text-sm text-tinta-2">{t('lotesAyuda')}</span>
          </span>
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="font-medium">{t('ocultoTitulo')}</legend>
        <label className="flex min-h-14 items-start gap-3 py-2">
          <input
            type="checkbox"
            checked={state.hidden}
            onChange={(e) => onChange({ hidden: e.target.checked })}
          />
          <span>
            <span className="block">{t('oculto')}</span>
            <span className="block text-sm text-tinta-2">{t('ocultoAyuda')}</span>
          </span>
        </label>
      </fieldset>
    </section>
  );
}
