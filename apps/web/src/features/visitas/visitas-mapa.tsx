'use client';

import type { Visita } from '@campos/shared/visitas';
import type { Map as MapLibreMap } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import { useCallback } from 'react';
import { Mapa } from '@/components/map';
import { boundsDe } from '@/components/map/marcador-campo';

/** Un punto por visita con ubicación; encuadra todos. Solo lo ven el responsable y los editores. */
export function VisitasMapa({
  visitas,
  className = 'h-72 w-full rounded',
}: {
  visitas: Visita[];
  className?: string;
}) {
  const conUbicacion = visitas.filter((v) => v.ubicacion);
  const onReady = useCallback(
    (map: MapLibreMap) => {
      const pts: Array<[number, number]> = [];
      for (const v of conUbicacion) {
        const u = v.ubicacion!;
        pts.push([u.lng, u.lat]);
        new maplibregl.Marker({ color: '#2f6b3a' })
          .setLngLat([u.lng, u.lat])
          .setPopup(
            new maplibregl.Popup({ offset: 24 }).setText(
              `${new Date(v.visitadaAt).toLocaleDateString('es-AR')} · ${v.authorNombre}`,
            ),
          )
          .addTo(map);
      }
      const b = boundsDe(pts);
      if (b) map.fitBounds(b, { padding: 50, maxZoom: 15, duration: 0 });
    },
    [conUbicacion],
  );
  const first = conUbicacion[0]?.ubicacion;
  return (
    <Mapa
      center={first ? [first.lng, first.lat] : undefined}
      zoom={13}
      className={className}
      onReady={onReady}
    />
  );
}
