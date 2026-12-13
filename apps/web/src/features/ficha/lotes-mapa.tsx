'use client';

import type { FichaLote } from '@campos/shared/ficha';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback } from 'react';
import { Mapa } from '@/components/map';

function toCollection(lotes: FichaLote[]) {
  return {
    type: 'FeatureCollection' as const,
    features: lotes
      .filter((l) => l.geom)
      .map((l) => ({
        type: 'Feature' as const,
        properties: {
          name: l.name,
          cultivo: l.cultivosActuales.map((c) => c.cultivo).join(' / '),
        },
        geometry: l.geom as GeoJSON.Polygon,
      })),
  };
}

/** Mapa con los polígonos de los lotes (el estilo base no tiene glyphs: el cultivo va en la lista). */
export function LotesMapa({ lotes, center }: { lotes: FichaLote[]; center: [number, number] }) {
  const onReady = useCallback(
    (map: MapLibreMap) => {
      const data = toCollection(lotes);
      map.addSource('lotes', { type: 'geojson', data });
      map.addLayer({
        id: 'lotes-fill',
        type: 'fill',
        source: 'lotes',
        paint: { 'fill-color': '#15803d', 'fill-opacity': 0.25 },
      });
      map.addLayer({
        id: 'lotes-line',
        type: 'line',
        source: 'lotes',
        paint: { 'line-color': '#166534', 'line-width': 2 },
      });
    },
    [lotes],
  );
  return <Mapa center={center} zoom={13} className="h-72 w-full rounded" onReady={onReady} />;
}
