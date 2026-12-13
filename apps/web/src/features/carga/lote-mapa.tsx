'use client';

import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef } from 'react';
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawRenderMode,
  ValidateNotSelfIntersecting,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { Mapa } from '@/components/map';
import { btnSecondary } from '@/features/campo-form/ui';

export interface LotePolygon {
  type: 'Polygon';
  coordinates: number[][][];
}
export interface LotePoint {
  type: 'Point';
  coordinates: [number, number];
}

export type LoteMapaModo = 'poligono' | 'punto' | 'ninguno';

interface Props {
  modo: LoteMapaModo;
  punto: LotePoint | null;
  polygon: LotePolygon | null;
  onPolygon: (p: LotePolygon | null) => void;
  onPunto: (p: LotePoint) => void;
  center?: [number, number];
}

const POINT_SOURCE = 'lote-punto';
const POLY_SOURCE = 'lote-poligono';

/**
 * Mapa del lote: dibujo del polígono con Terra Draw o marcado de un punto. Los clics sobre el
 * mapa solo marcan el punto en modo `punto`; en `poligono` los toma Terra Draw.
 */
export function LoteMapa({ modo, punto, polygon, onPolygon, onPunto, center }: Props) {
  const t = useTranslations('carga.lote');
  const drawRef = useRef<TerraDraw | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const cbs = useRef({ onPolygon });
  cbs.current = { onPolygon };

  const onReady = useCallback((map: MapLibreMap) => {
    mapRef.current = map;
    map.addSource(POLY_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: `${POLY_SOURCE}-fill`,
      type: 'fill',
      source: POLY_SOURCE,
      paint: { 'fill-color': '#15803d', 'fill-opacity': 0.3 },
    });
    map.addLayer({
      id: `${POLY_SOURCE}-line`,
      type: 'line',
      source: POLY_SOURCE,
      paint: { 'line-color': '#15803d', 'line-width': 3 },
    });
    map.addSource(POINT_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: POINT_SOURCE,
      type: 'circle',
      source: POINT_SOURCE,
      paint: {
        'circle-radius': 9,
        'circle-color': '#15803d',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#ffffff',
      },
    });
    const draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map }),
      modes: [
        new TerraDrawPolygonMode({
          validation: (feature, { updateType }) =>
            updateType === 'finish' ? ValidateNotSelfIntersecting(feature) : { valid: true },
        }),
        new TerraDrawRenderMode({ modeName: 'render', styles: {} }),
      ],
    });
    draw.start();
    draw.setMode('render');
    draw.on('finish', (id) => {
      const f = draw.getSnapshotFeature(id);
      if (f?.geometry.type === 'Polygon') {
        cbs.current.onPolygon(f.geometry as LotePolygon);
        // La figura final la dibuja nuestra capa (ver efecto de `polygon`), no Terra Draw.
        draw.clear();
        draw.setMode('render');
      }
    });
    drawRef.current = draw;
  }, []);

  useEffect(
    () => () => {
      drawRef.current?.stop();
      drawRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const src = mapRef.current?.getSource(POINT_SOURCE) as GeoJSONSource | undefined;
    src?.setData({
      type: 'FeatureCollection',
      features: punto ? [{ type: 'Feature', properties: {}, geometry: punto }] : [],
    });
  }, [punto]);

  useEffect(() => {
    const src = mapRef.current?.getSource(POLY_SOURCE) as GeoJSONSource | undefined;
    src?.setData({
      type: 'FeatureCollection',
      features: polygon ? [{ type: 'Feature', properties: {}, geometry: polygon }] : [],
    });
  }, [polygon]);

  useEffect(() => {
    if (modo !== 'poligono') drawRef.current?.setMode('render');
  }, [modo]);

  function empezar() {
    const draw = drawRef.current;
    if (!draw) return;
    draw.clear();
    onPolygon(null);
    draw.setMode('polygon');
  }

  function borrar() {
    drawRef.current?.clear();
    drawRef.current?.setMode('render');
    onPolygon(null);
  }

  return (
    <div className="space-y-2">
      <Mapa
        className="h-80 w-full rounded"
        center={center}
        zoom={center ? 14 : 6}
        onReady={onReady}
        onClick={(l) => {
          if (modo === 'punto') onPunto({ type: 'Point', coordinates: [l.lng, l.lat] });
        }}
      />
      {modo === 'poligono' && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnSecondary} onClick={empezar}>
            {t('dibujar')}
          </button>
          <button type="button" className="underline" onClick={borrar}>
            {t('borrarDibujo')}
          </button>
        </div>
      )}
    </div>
  );
}
