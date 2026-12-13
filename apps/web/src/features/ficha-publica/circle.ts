/** Radio del círculo de ubicación aproximada: `location_public` se desplaza hasta 3 km. */
export const APROX_RADIUS_M = 3000;

const EARTH_M = 111_320; // metros por grado de latitud

/** Polígono GeoJSON (anillo cerrado) que aproxima un círculo de `radiusM` metros. */
export interface CircleFeature {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: { type: 'Polygon'; coordinates: [number, number][][] };
}

export function circlePolygon(
  center: { lat: number; lng: number },
  radiusM = APROX_RADIUS_M,
  steps = 64,
): CircleFeature {
  const dLat = radiusM / EARTH_M;
  const dLng = radiusM / (EARTH_M * Math.cos((center.lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    ring.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  ring.push(ring[0] as [number, number]);
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
