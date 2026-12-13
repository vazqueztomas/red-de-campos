'use client';

import { useTranslations } from 'next-intl';
import type { CampoFormState, FormErrors } from './form-state';
import { GeoSelects } from './geo-selects';
import { inputCls } from './ui';

interface Props {
  state: CampoFormState;
  errors: FormErrors;
  lockCountry?: boolean;
  onChange: (patch: Partial<CampoFormState>) => void;
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? (
    <span role="alert" className="block text-sm text-peligro">
      {msg}
    </span>
  ) : null;
}

export function DatosFields({ state, errors, lockCountry, onChange }: Props) {
  const t = useTranslations('campo.crear');
  const err = (k: keyof CampoFormState) => (errors[k] ? t(`errores.${errors[k]}`) : undefined);
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{t('datos.titulo')}</h2>
      <label className="block">
        <span className="text-sm font-semibold">{t('datos.nombre')}</span>
        <input
          className={inputCls}
          value={state.name}
          maxLength={120}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <FieldError msg={err('name')} />
      </label>

      <GeoSelects
        countryCode={state.countryCode}
        area1Id={state.area1Id}
        area2Id={state.area2Id}
        lockCountry={lockCountry}
        errors={{ countryCode: err('countryCode'), area1Id: err('area1Id') }}
        onChange={onChange}
      />

      <label className="block">
        <span className="text-sm font-semibold">{t('datos.localidad')}</span>
        <input
          className={inputCls}
          value={state.localidad}
          maxLength={120}
          onChange={(e) => onChange({ localidad: e.target.value })}
        />
        <FieldError msg={err('localidad')} />
      </label>

      <label className="block">
        <span className="text-sm font-semibold">{t('datos.superficie')}</span>
        <input
          className={inputCls}
          inputMode="decimal"
          value={state.superficieHa}
          onChange={(e) => onChange({ superficieHa: e.target.value })}
        />
        <span className="block text-sm text-tinta-2">{t('datos.superficieAyuda')}</span>
        <FieldError msg={err('superficieHa')} />
      </label>

      <label className="block">
        <span className="text-sm font-semibold">{t('datos.comoLlegar')}</span>
        <textarea
          className={inputCls}
          rows={3}
          maxLength={2000}
          value={state.comoLlegar}
          onChange={(e) => onChange({ comoLlegar: e.target.value })}
        />
        <span className="block text-sm text-tinta-2">{t('datos.comoLlegarAyuda')}</span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold">{t('datos.contactoNombre')}</span>
          <input
            className={inputCls}
            value={state.contactoNombre}
            maxLength={120}
            onChange={(e) => onChange({ contactoNombre: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">{t('datos.contactoTelefono')}</span>
          <input
            className={inputCls}
            type="tel"
            value={state.contactoTelefono}
            maxLength={40}
            onChange={(e) => onChange({ contactoTelefono: e.target.value })}
          />
          <span className="block text-sm text-tinta-2">{t('datos.contactoTelefonoAyuda')}</span>
        </label>
      </div>

      <fieldset className="space-y-2" data-testid="contacto-visibilidad">
        <legend className="text-sm font-semibold">{t('datos.contactoVisibilidad')}</legend>
        <p className="text-sm text-tinta-2">{t('datos.contactoVisibilidadAyuda')}</p>
        {(['nadie', 'miembros', 'cuentas'] as const).map((v) => (
          <label key={v} className="flex items-start gap-2">
            <input
              type="radio"
              name="contactoVisibilidad"
              checked={state.contactoVisibilidad === v}
              onChange={() => onChange({ contactoVisibilidad: v })}
            />
            <span>
              <span className="block">{t(`datos.contactoVis.${v}`)}</span>
              <span className="block text-sm text-tinta-2">{t(`datos.contactoVis.${v}Ayuda`)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <label className="flex min-h-14 items-start gap-3 py-2">
        <input
          type="checkbox"
          checked={state.showResponsableName}
          onChange={(e) => onChange({ showResponsableName: e.target.checked })}
        />
        <span className="text-sm font-semibold">{t('datos.mostrarNombre')}</span>
      </label>
    </section>
  );
}
