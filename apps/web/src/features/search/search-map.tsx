'use client';

import type { PublicCampo } from '@campos/shared/campos';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Mapa } from '@/components/map';
import { agregarMarcadorCampo, boundsDe, MARCADOR_COLOR } from '@/components/map/marcador-campo';
import { useMarcadorTextos } from '@/components/map/use-marcador-textos';
import { circlePolygon } from '@/features/ficha-publica/circle';
import { paths } from '@/lib/routes';

const SOURCE = 'campos-aprox';
/** Con pocos resultados el nombre se ve siempre; con más, al pasar el mouse o con foco. */
const ETIQUETAS_SIEMPRE_HASTA = 6;

/** Zonas aproximadas (círculos de ~3 km) de los resultados. Solo usa `ubicacionAprox`. */
export function zonasCollection(items: PublicCampo[]) {
  return {
    type: 'FeatureCollection' as const,
    features: items.map((c) => ({
      type: 'Feature' as const,
      properties: { id: c.id },
      geometry: circlePolygon(c.ubicacionAprox).geometry,
    })),
  };
}

export function SearchMap({ items }: { items: PublicCampo[] }) {
  const t = useTranslations('search');
  const textos = useMarcadorTextos();
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const markers = useRef<Marker[]>([]);

  // Zonas y encuadre: cuando cambian los resultados.
  useEffect(() => {
    if (!map) return;
    const data = zonasCollection(items);
    const src = map.getSource(SOURCE) as GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
    } else {
      map.addSource(SOURCE, { type: 'geojson', data });
      map.addLayer({
        id: `${SOURCE}-fill`,
        type: 'fill',
        source: SOURCE,
        paint: { 'fill-color': MARCADOR_COLOR.zonaRelleno, 'fill-opacity': 0.18 },
      });
      map.addLayer({
        id: `${SOURCE}-line`,
        type: 'line',
        source: SOURCE,
        paint: {
          'line-color': MARCADOR_COLOR.campoBorde,
          'line-width': 2,
          'line-dasharray': [2, 1.5],
        },
      });
      map.addLayer({
        id: `${SOURCE}-sel`,
        type: 'fill',
        source: SOURCE,
        filter: ['==', ['get', 'id'], ''],
        paint: { 'fill-color': MARCADOR_COLOR.zonaSeleccionada, 'fill-opacity': 0.35 },
      });
      map.on('click', `${SOURCE}-fill`, (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') setSelectedId(id);
      });
    }
    const b = boundsDe(items.map((c) => [c.ubicacionAprox.lng, c.ubicacionAprox.lat]));
    if (b) map.fitBounds(b, { padding: 60, maxZoom: 11, duration: 0 });
  }, [map, items]);

  // Marcadores: se rehacen al cambiar resultados o selección (son pocos, una página).
  useEffect(() => {
    if (!map) return;
    for (const m of markers.current) m.remove();
    const pocos = items.length <= ETIQUETAS_SIEMPRE_HASTA;
    markers.current = items.map((c) =>
      agregarMarcadorCampo(
        maplibregl,
        map,
        [c.ubicacionAprox.lng, c.ubicacionAprox.lat],
        {
          nombre: c.name,
          variante: 'aprox',
          seleccionado: c.id === selectedId,
          etiquetaVisible: pocos,
          onSelect: () => setSelectedId(c.id),
        },
        textos,
      ),
    );
    if (map.getLayer(`${SOURCE}-sel`)) {
      map.setFilter(`${SOURCE}-sel`, ['==', ['get', 'id'], selectedId ?? '']);
    }
    return () => {
      for (const m of markers.current) m.remove();
      markers.current = [];
    };
  }, [map, items, selectedId, textos]);

  // Al elegir un campo, el mapa se centra en su zona.
  useEffect(() => {
    if (!map || !selectedId) return;
    const c = items.find((i) => i.id === selectedId);
    if (c) map.easeTo({ center: [c.ubicacionAprox.lng, c.ubicacionAprox.lat], duration: 400 });
  }, [map, items, selectedId]);

  const selected = items.find((c) => c.id === selectedId);
  return (
    <div data-testid="search-map">
      <Mapa className="h-96 w-full rounded border" onReady={setMap} />
      <p className="mt-1 text-xs text-tinta-2">{t('results.ubicacionAprox')}</p>
      {selected && (
        <p className="mt-2 text-sm" aria-live="polite" data-testid="search-map-seleccionado">
          <Link href={paths.campo(selected.id)} className="font-medium underline">
            {selected.name}
          </Link>{' '}
          — {selected.localidad}
        </p>
      )}
    </div>
  );
}
