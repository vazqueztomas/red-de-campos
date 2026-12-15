'use client';

import type { LluviasZonasDto } from '@campos/shared/lluvias-zona';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { Mapa } from '@/components/map';
import { MARCADOR_COLOR } from '@/components/map/marcador-campo';
import { colorDe } from './escala';

const SOURCE = 'zonas-lluvia';

export interface PuntoMapa {
  lat: number;
  lng: number;
}

function zonasGeoJson(z: LluviasZonasDto | null) {
  return {
    type: 'FeatureCollection' as const,
    features: (z?.celdas ?? []).map((c) => {
      const [w, s, e, n] = c.bbox;
      return {
        type: 'Feature' as const,
        properties: {
          color: colorDe(c.mm, z!.periodo),
          estimada: c.fuente === 'estimada' ? 1 : 0,
        },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [
            [
              [w, s],
              [e, s],
              [e, n],
              [w, n],
              [w, s],
            ],
          ],
        },
      };
    }),
  };
}

/** Mapa con las zonas coloreadas por lluvia y el lugar elegido. Un toque elige un punto. */
export function ZonaMap({
  zonas,
  lugar,
  onPick,
}: {
  zonas: LluviasZonasDto | null;
  lugar: PuntoMapa | null;
  onPick: (p: PuntoMapa) => void;
}) {
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);

  useEffect(() => {
    if (!map) return;
    const data = zonasGeoJson(zonas);
    const src = map.getSource(SOURCE) as GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
      return;
    }
    map.addSource(SOURCE, { type: 'geojson', data });
    map.addLayer({
      id: `${SOURCE}-fill`,
      type: 'fill',
      source: SOURCE,
      paint: {
        'fill-color': ['get', 'color'],
        // Las celdas estimadas por satélite quedan más tenues que las de campos.
        'fill-opacity': ['case', ['==', ['get', 'estimada'], 1], 0.35, 0.7],
      },
    });
    map.addLayer({
      id: `${SOURCE}-line`,
      type: 'line',
      source: SOURCE,
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 1.5,
        'line-dasharray': [2, 2],
      },
      filter: ['==', ['get', 'estimada'], 1],
    });
  }, [map, zonas]);

  useEffect(() => {
    if (!map) return;
    marker.current?.remove();
    marker.current = null;
    if (!lugar) return;
    marker.current = new maplibregl.Marker({ color: MARCADOR_COLOR.seleccionado })
      .setLngLat([lugar.lng, lugar.lat])
      .addTo(map);
    map.easeTo({ center: [lugar.lng, lugar.lat], zoom: Math.max(map.getZoom(), 8), duration: 400 });
    return () => {
      marker.current?.remove();
      marker.current = null;
    };
  }, [map, lugar]);

  return (
    <div data-testid="zona-map">
      <Mapa
        className="h-[55vh] min-h-72 w-full rounded border"
        onReady={setMap}
        onClick={({ lat, lng }) => onPick({ lat, lng })}
        sateliteToggle={false}
      />
    </div>
  );
}
