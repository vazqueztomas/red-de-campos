'use client';

import type { LatLng } from '@campos/shared/campos';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Mapa } from '@/components/map';
import { agregarMarcadorCampo } from '@/components/map/marcador-campo';
import { useMarcadorTextos } from '@/components/map/use-marcador-textos';
import { inputCls } from './ui';

interface Props {
  value: LatLng | null;
  onChange: (l: LatLng) => void;
  /** Nombre del campo para la etiqueta del pin (si todavía no tiene, "Tu campo"). */
  nombre?: string;
  error?: string;
}

/**
 * Mapa para marcar el punto del campo (la vista satelital la trae `<Mapa>`). El punto es un pin
 * con el nombre: se pone con un clic, se arrastra para ajustarlo y el mapa lo sigue.
 */
export function UbicacionPicker({ value, onChange, nombre, error }: Props) {
  const t = useTranslations('campo.crear.mapa');
  const tm = useTranslations('common.map.marcador');
  const textos = useMarcadorTextos();
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [geoError, setGeoError] = useState(false);
  const etiqueta = nombre?.trim() || tm('sinNombre');

  const onReady = useCallback((m: MapLibreMap) => {
    mapRef.current = m;
    setMap(m);
  }, []);

  // El pin se rehace si cambia el nombre (la etiqueta) y se mueve si cambia el punto.
  useEffect(() => {
    if (!map) return;
    marker.current?.remove();
    marker.current = null;
    if (!value) return;
    const mk = agregarMarcadorCampo(
      maplibregl,
      map,
      [value.lng, value.lat],
      { nombre: etiqueta, variante: 'exacto' },
      textos,
      { draggable: true },
    );
    mk.on('dragend', () => {
      const p = mk.getLngLat();
      onChangeRef.current({ lat: p.lat, lng: p.lng });
    });
    marker.current = mk;
    return () => {
      mk.remove();
    };
  }, [map, value, etiqueta, textos]);

  // Si el punto queda fuera de la vista (coordenadas escritas a mano), el mapa lo sigue.
  useEffect(() => {
    if (!map || !value) return;
    if (!map.getBounds().contains([value.lng, value.lat])) {
      map.easeTo({ center: [value.lng, value.lat], zoom: Math.max(map.getZoom(), 12) });
    }
  }, [map, value]);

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
