'use client';

import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback } from 'react';
import { Mapa } from '@/components/map';
import { circlePolygon } from './circle';

/** Mapa con el círculo de ubicación aproximada (nunca un punto exacto). */
export function UbicacionMapa({ lat, lng }: { lat: number; lng: number }) {
  const onReady = useCallback(
    (map: MapLibreMap) => {
      map.addSource('aprox', { type: 'geojson', data: circlePolygon({ lat, lng }) });
      map.addLayer({
        id: 'aprox-fill',
        type: 'fill',
        source: 'aprox',
        paint: { 'fill-color': '#15803d', 'fill-opacity': 0.2 },
      });
      map.addLayer({
        id: 'aprox-line',
        type: 'line',
        source: 'aprox',
        paint: { 'line-color': '#15803d', 'line-width': 2 },
      });
    },
    [lat, lng],
  );
  return <Mapa center={[lng, lat]} zoom={10} className="h-64 w-full rounded" onReady={onReady} />;
}
