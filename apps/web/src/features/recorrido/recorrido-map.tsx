'use client';

import type { Punto } from '@campos/shared/recorrido';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Mapa } from '@/components/map';
import { boundsDe, MARCADOR_COLOR } from '@/components/map/marcador-campo';

const SOURCE = 'recorrido-linea';

export interface ParadaMapa extends Punto {
  id: string;
  name: string;
}

/** Círculo numerado (el orden de visita), con el nombre como texto accesible. */
function numerado(n: number, nombre: string, color: string) {
  const el = document.createElement('div');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${n}. ${nombre}`);
  el.title = `${n}. ${nombre}`;
  el.textContent = String(n);
  el.style.cssText = `width:32px;height:32px;border-radius:9999px;background:${color};color:#fff;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;`;
  return el;
}

/** Mapa del recorrido: marcadores numerados y una línea recta entre paradas (orientativa). */
export function RecorridoMap({ paradas, inicio }: { paradas: ParadaMapa[]; inicio: Punto | null }) {
  const t = useTranslations('recorrido');
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const markers = useRef<Marker[]>([]);

  useEffect(() => {
    if (!map) return;
    for (const m of markers.current) m.remove();
    const coords: [number, number][] = [];
    if (inicio) coords.push([inicio.lng, inicio.lat]);
    for (const p of paradas) coords.push([p.lng, p.lat]);

    markers.current = paradas.map((p, i) =>
      new maplibregl.Marker({ element: numerado(i + 1, p.name, MARCADOR_COLOR.campo) })
        .setLngLat([p.lng, p.lat])
        .addTo(map),
    );
    if (inicio) {
      const el = numerado(0, t('resultado.primero'), MARCADOR_COLOR.seleccionado);
      el.textContent = '●';
      markers.current.push(
        new maplibregl.Marker({ element: el }).setLngLat([inicio.lng, inicio.lat]).addTo(map),
      );
    }

    const data = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: coords },
    };
    const src = map.getSource(SOURCE) as GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
    } else {
      map.addSource(SOURCE, { type: 'geojson', data });
      map.addLayer({
        id: SOURCE,
        type: 'line',
        source: SOURCE,
        paint: {
          'line-color': MARCADOR_COLOR.seleccionado,
          'line-width': 3,
          'line-dasharray': [2, 1.5],
        },
      });
    }
    const b = boundsDe(coords);
    if (b) map.fitBounds(b, { padding: 50, maxZoom: 12, duration: 0 });
    return () => {
      for (const m of markers.current) m.remove();
      markers.current = [];
    };
  }, [map, paradas, inicio, t]);

  return (
    <div data-testid="recorrido-map">
      <Mapa className="h-80 w-full rounded border" onReady={setMap} />
    </div>
  );
}
