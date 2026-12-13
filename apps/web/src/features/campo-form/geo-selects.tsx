'use client';

import type { AdminAreaDto, CountryDto } from '@campos/shared/geo';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { inputCls } from './ui';

interface Props {
  countryCode: string;
  area1Id: string;
  area2Id: string;
  /** En edición el país no se cambia. */
  lockCountry?: boolean;
  errors?: { countryCode?: string; area1Id?: string };
  onChange: (patch: { countryCode?: string; area1Id?: string; area2Id?: string }) => void;
}

export function GeoSelects({
  countryCode,
  area1Id,
  area2Id,
  lockCountry,
  errors,
  onChange,
}: Props) {
  const t = useTranslations('campo.crear');
  const [countries, setCountries] = useState<CountryDto[]>([]);
  const [areas1, setAreas1] = useState<AdminAreaDto[] | null>(null);
  const [areas2, setAreas2] = useState<AdminAreaDto[]>([]);

  useEffect(() => {
    let alive = true;
    api<{ items: CountryDto[] }>('/countries')
      .then((r) => alive && setCountries(r.items))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!countryCode) return;
    let alive = true;
    setAreas1(null);
    api<{ items: AdminAreaDto[] }>('/admin-areas', { query: { country: countryCode, level: 1 } })
      .then((r) => alive && setAreas1(r.items))
      .catch(() => alive && setAreas1([]));
    return () => {
      alive = false;
    };
  }, [countryCode]);

  useEffect(() => {
    if (!countryCode || !area1Id) {
      setAreas2([]);
      return;
    }
    let alive = true;
    api<{ items: AdminAreaDto[] }>('/admin-areas', {
      query: { country: countryCode, level: 2, parent: area1Id },
    })
      .then((r) => alive && setAreas2(r.items))
      .catch(() => alive && setAreas2([]));
    return () => {
      alive = false;
    };
  }, [countryCode, area1Id]);

  return (
    <>
      <label className="block">
        <span className="text-sm font-semibold">{t('datos.pais')}</span>
        <select
          className={inputCls}
          value={countryCode}
          disabled={lockCountry}
          onChange={(e) => onChange({ countryCode: e.target.value, area1Id: '', area2Id: '' })}
        >
          {countries.length === 0 && countryCode && (
            <option value={countryCode}>{countryCode}</option>
          )}
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
        {lockCountry && <span className="text-sm text-tinta-2">{t('editar.paisFijo')}</span>}
        {errors?.countryCode && (
          <span role="alert" className="text-sm text-peligro">
            {errors.countryCode}
          </span>
        )}
      </label>

      <label className="block">
        <span className="text-sm font-semibold">{t('datos.provincia')}</span>
        <select
          className={inputCls}
          value={area1Id}
          disabled={areas1 === null}
          onChange={(e) => onChange({ area1Id: e.target.value, area2Id: '' })}
        >
          <option value="">{areas1 === null ? t('datos.cargandoAreas') : t('datos.elegir')}</option>
          {areas1?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {areas1 !== null && areas1.length === 0 && (
          <span className="text-sm text-tinta-2">{t('datos.sinAreas')}</span>
        )}
        {errors?.area1Id && (
          <span role="alert" className="text-sm text-peligro">
            {errors.area1Id}
          </span>
        )}
      </label>

      {area1Id && areas2.length > 0 && (
        <label className="block">
          <span className="text-sm font-semibold">{t('datos.partido')}</span>
          <select
            className={inputCls}
            value={area2Id}
            onChange={(e) => onChange({ area2Id: e.target.value })}
          >
            <option value="">{t('datos.sinPartido')}</option>
            {areas2.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
