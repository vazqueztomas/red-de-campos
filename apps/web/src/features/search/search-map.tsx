'use client';

import type { PublicCampo } from '@campos/shared/campos';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Mapa } from '@/components/map';
import { paths } from '@/lib/routes';
import { circlePolygon } from './circle';

const SOURCE = 'campos-aprox';

export function SearchMap({ items }: { items: PublicCampo[] }) {
  const t = useTranslations('search');
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!map) return;
    const data = {
      type: 'FeatureCollection' as const,
      features: items.map((c) => ({
        type: 'Feature' as const,
        properties: { id: c.id },
        geometry: { type: 'Polygon' as const, coordinates: [circlePolygon(c.ubicacionAprox)] },
      })),
    };
    const src = map.getSource(SOURCE) as GeoJSONSource | undefined;
    if (src) {
      src.setData(data);
    } else {
      map.addSource(SOURCE, { type: 'geojson', data });
      map.addLayer({
        id: `${SOURCE}-fill`,
        type: 'fill',
        source: SOURCE,
        paint: { 'fill-color': '#15803d', 'fill-opacity': 0.3 },
      });
      map.addLayer({
        id: `${SOURCE}-line`,
        type: 'line',
        source: SOURCE,
        paint: { 'line-color': '#166534', 'line-width': 2 },
      });
      map.on('click', `${SOURCE}-fill`, (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') setSelectedId(id);
      });
    }
    if (items.length > 0) {
      let minLng = 180;
      let maxLng = -180;
      let minLat = 90;
      let maxLat = -90;
      for (const c of items) {
        minLng = Math.min(minLng, c.ubicacionAprox.lng);
        maxLng = Math.max(maxLng, c.ubicacionAprox.lng);
        minLat = Math.min(minLat, c.ubicacionAprox.lat);
        maxLat = Math.max(maxLat, c.ubicacionAprox.lat);
      }
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 60, maxZoom: 11, duration: 0 },
      );
    }
  }, [map, items]);

  const selected = items.find((c) => c.id === selectedId);
  return (
    <div data-testid="search-map">
      <Mapa className="h-96 w-full rounded border" onReady={setMap} />
      <p className="mt-1 text-xs text-tinta-2">{t('results.ubicacionAprox')}</p>
      {selected && (
        <p className="mt-2 text-sm">
          <Link href={paths.campo(selected.id)} className="font-medium underline">
            {selected.name}
          </Link>{' '}
          — {selected.localidad}
        </p>
      )}
    </div>
  );
}
