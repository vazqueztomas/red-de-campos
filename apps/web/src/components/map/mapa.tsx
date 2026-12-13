'use client';

import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import {
  MAP_TILE_SIZE,
  MAP_TILES_ATTRIBUTION,
  MAP_TILES_MAX_ZOOM,
  MAP_TILES_URL,
} from '@/lib/config';

/** Estilo raster mínimo con el proveedor configurado por env (ver `lib/config.ts`). */
export function buildBaseStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      base: {
        type: 'raster',
        tiles: [MAP_TILES_URL],
        tileSize: MAP_TILE_SIZE,
        maxzoom: MAP_TILES_MAX_ZOOM,
        attribution: MAP_TILES_ATTRIBUTION,
      },
    },
    layers: [{ id: 'base', type: 'raster', source: 'base' }],
  };
}

export interface MapaProps {
  /** [lng, lat] */
  center?: [number, number];
  zoom?: number;
  className?: string;
  /** Recibe la instancia ya cargada para agregar capas, marcadores o dibujo. */
  onReady?: (map: MapLibreMap) => void;
  onClick?: (lngLat: { lng: number; lat: number }) => void;
}

// Centro por defecto: Pergamino (zona del seed).
const DEFAULT_CENTER: [number, number] = [-60.57, -33.89];

export function Mapa({
  center = DEFAULT_CENTER,
  zoom = 6,
  className = 'h-80 w-full',
  onReady,
  onClick,
}: MapaProps) {
  const t = useTranslations('common');
  const container = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  const onClickRef = useRef(onClick);
  onReadyRef.current = onReady;
  onClickRef.current = onClick;

  // biome-ignore lint/correctness/useExhaustiveDependencies: el mapa se crea una sola vez
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: buildBaseStyle(),
      center,
      zoom,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => onReadyRef.current?.(map));
    map.on('click', (e: maplibregl.MapMouseEvent) =>
      onClickRef.current?.({ lng: e.lngLat.lng, lat: e.lngLat.lat }),
    );
    return () => map.remove();
  }, []);

  return (
    <div
      ref={container}
      className={className}
      role="application"
      aria-label={t('map.label')}
      data-testid="mapa"
    />
  );
}
