'use client';

import type { LatLng } from '@campos/shared/campos';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Mapa } from '@/components/map';
import { inputCls } from './ui';

const POINT_SOURCE = 'campo-punto';

interface Props {
  value: LatLng | null;
  onChange: (l: LatLng) => void;
  error?: string;
}

function toFeatures(v: LatLng | null) {
  return {
    type: 'FeatureCollection' as const,
    features: v
      ? [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: { type: 'Point' as const, coordinates: [v.lng, v.lat] },
          },
        ]
      : [],
  };
}

/** Mapa para marcar el punto del campo (la vista satelital la trae `<Mapa>`). */
export function UbicacionPicker({ value, onChange, error }: Props) {
  const t = useTranslations('campo.crear.mapa');
  const mapRef = useRef<MapLibreMap | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [geoError, setGeoError] = useState(false);

  const sync = useCallback((map: MapLibreMap, v: LatLng | null) => {
    (map.getSource(POINT_SOURCE) as GeoJSONSource | undefined)?.setData(toFeatures(v));
  }, []);

  const onReady = useCallback((map: MapLibreMap) => {
    mapRef.current = map;
    map.addSource(POINT_SOURCE, { type: 'geojson', data: toFeatures(valueRef.current) });
    map.addLayer({
      id: 'campo-punto',
      type: 'circle',
      source: POINT_SOURCE,
      paint: {
        'circle-radius': 9,
        'circle-color': '#15803d',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#ffffff',
      },
    });
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map) sync(map, value);
  }, [value, sync]);

  function locateMe() {
    setGeoError(false);
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        const l = { lat: p.coords.latitude, lng: p.coords.longitude };
        onChange(l);
        mapRef.current?.flyTo({ center: [l.lng, l.lat], zoom: 14 });
      },
      () => setGeoError(true),
    );
  }

  const [text, setText] = useState({ lat: '', lng: '' });
  // Si el punto cambia desde afuera (clic en el mapa, geolocalización), se refleja en los inputs.
  useEffect(() => {
    if (!value) return;
    setText((cur) => {
      const same =
        Number(cur.lat.replace(',', '.')) === value.lat &&
        Number(cur.lng.replace(',', '.')) === value.lng;
      return same
        ? cur
        : { lat: String(Number(value.lat.toFixed(6))), lng: String(Number(value.lng.toFixed(6))) };
    });
  }, [value]);

  function setCoord(key: 'lat' | 'lng', raw: string) {
    const next = { ...text, [key]: raw };
    setText(next);
    const lat = Number(next.lat.replace(',', '.'));
    const lng = Number(next.lng.replace(',', '.'));
    if (
      next.lat.trim() !== '' &&
      next.lng.trim() !== '' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng)
    ) {
      onChange({ lat, lng });
    }
  }

  const hasPoint = value !== null;

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t('titulo')}</h2>
      <p className="text-sm text-tinta-2">{t('ayuda')}</p>
      <Mapa
        className="h-80 w-full rounded"
        center={hasPoint ? [value.lng, value.lat] : undefined}
        zoom={hasPoint ? 14 : 6}
        onReady={onReady}
        onClick={(l) => onChange({ lat: l.lat, lng: l.lng })}
      />
      <div className="flex flex-wrap gap-4">
        <button type="button" className="underline" onClick={locateMe}>
          {t('usarMiUbicacion')}
        </button>
      </div>
      {geoError && (
        <p role="alert" className="text-sm text-peligro">
          {t('sinUbicacion')}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-sm font-semibold">{t('latitud')}</span>
          <input
            className={inputCls}
            inputMode="decimal"
            value={text.lat}
            onChange={(e) => setCoord('lat', e.target.value)}
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">{t('longitud')}</span>
          <input
            className={inputCls}
            inputMode="decimal"
            value={text.lng}
            onChange={(e) => setCoord('lng', e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
    </section>
  );
}
