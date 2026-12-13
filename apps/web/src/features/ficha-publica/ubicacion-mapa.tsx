'use client';

import type { Map as MapLibreMap } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import { useCallback } from 'react';
import { Mapa } from '@/components/map';
import { agregarMarcadorCampo, boundsDe, MARCADOR_COLOR } from '@/components/map/marcador-campo';
import { useMarcadorTextos } from '@/components/map/use-marcador-textos';
import { circlePolygon } from './circle';

/**
 * Mapa de la ficha pública: zona aproximada (círculo de ~3 km alrededor de `ubicacionAprox`)
 * con una etiqueta con el nombre. Nunca un pin exacto: la API no manda el punto real.
 */
export function UbicacionMapa({ lat, lng, nombre }: { lat: number; lng: number; nombre: string }) {
  const textos = useMarcadorTextos();
  const onReady = useCallback(
    (map: MapLibreMap) => {
      const circle = circlePolygon({ lat, lng });
      map.addSource('aprox', { type: 'geojson', data: circle });
      map.addLayer({
        id: 'aprox-fill',
        type: 'fill',
        source: 'aprox',
        paint: { 'fill-color': MARCADOR_COLOR.zonaRelleno, 'fill-opacity': 0.18 },
      });
      map.addLayer({
        id: 'aprox-line',
        type: 'line',
        source: 'aprox',
        paint: {
          'line-color': MARCADOR_COLOR.campoBorde,
          'line-width': 2.5,
          'line-dasharray': [2, 1.5],
        },
      });
      agregarMarcadorCampo(maplibregl, map, [lng, lat], { nombre, variante: 'aprox' }, textos);
      const b = boundsDe(circle.geometry.coordinates[0] ?? []);
      if (b) map.fitBounds(b, { padding: 40, duration: 0 });
    },
    [lat, lng, nombre, textos],
  );
  return <Mapa center={[lng, lat]} zoom={11} className="h-64 w-full rounded" onReady={onReady} />;
}
