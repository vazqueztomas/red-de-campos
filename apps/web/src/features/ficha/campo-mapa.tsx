'use client';

import type { FichaLote } from '@campos/shared/ficha';
import type { Map as MapLibreMap } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import { useCallback } from 'react';
import { Mapa } from '@/components/map';
import { agregarMarcadorCampo, boundsDe, MARCADOR_COLOR } from '@/components/map/marcador-campo';
import { useMarcadorTextos } from '@/components/map/use-marcador-textos';

export function lotesCollection(lotes: FichaLote[]) {
  return {
    type: 'FeatureCollection' as const,
    features: lotes
      .filter((l) => l.geom)
      .map((l) => ({
        type: 'Feature' as const,
        properties: { name: l.name },
        geometry: l.geom as GeoJSON.Polygon,
      })),
  };
}

/** Puntos [lng, lat] a encuadrar: el punto del campo y todos los vértices de los lotes. */
export function puntosAEncuadrar(location: { lat: number; lng: number }, lotes: FichaLote[]) {
  const pts: Array<[number, number]> = [[location.lng, location.lat]];
  for (const f of lotesCollection(lotes).features) {
    for (const ring of f.geometry.coordinates) {
      for (const p of ring) pts.push([p[0] as number, p[1] as number]);
    }
  }
  return pts;
}

/**
 * Mapa de la ficha completa (solo miembros): pin en el punto exacto con el nombre del campo y
 * los polígonos de los lotes. Se centra solo: encuadra el pin y los lotes.
 */
export function CampoMapa({
  nombre,
  location,
  lotes,
  className = 'h-72 w-full rounded',
}: {
  nombre: string;
  location: { lat: number; lng: number };
  lotes: FichaLote[];
  className?: string;
}) {
  const textos = useMarcadorTextos();
  const onReady = useCallback(
    (map: MapLibreMap) => {
      const data = lotesCollection(lotes);
      if (data.features.length > 0) {
        map.addSource('lotes', { type: 'geojson', data });
        map.addLayer({
          id: 'lotes-fill',
          type: 'fill',
          source: 'lotes',
          paint: { 'fill-color': MARCADOR_COLOR.zonaRelleno, 'fill-opacity': 0.22 },
        });
        map.addLayer({
          id: 'lotes-line',
          type: 'line',
          source: 'lotes',
          paint: { 'line-color': MARCADOR_COLOR.campoBorde, 'line-width': 2 },
        });
        const b = boundsDe(puntosAEncuadrar(location, lotes));
        if (b) map.fitBounds(b, { padding: 50, maxZoom: 15, duration: 0 });
      }
      agregarMarcadorCampo(
        maplibregl,
        map,
        [location.lng, location.lat],
        { nombre, variante: 'exacto' },
        textos,
      );
    },
    [lotes, location, nombre, textos],
  );
  return (
    <Mapa center={[location.lng, location.lat]} zoom={14} className={className} onReady={onReady} />
  );
}
