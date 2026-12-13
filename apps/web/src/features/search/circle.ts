export const APPROX_RADIUS_KM = 5;

/** Polígono GeoJSON (anillo cerrado) que aproxima un círculo de `radiusKm` alrededor de un punto. */
export function circlePolygon(
  center: { lat: number; lng: number },
  radiusKm = APPROX_RADIUS_KM,
  steps = 48,
): [number, number][] {
  const kmPerDegLat = 111.32;
  const kmPerDegLng = kmPerDegLat * Math.cos((center.lat * Math.PI) / 180);
  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    ring.push([
      center.lng + (radiusKm * Math.cos(a)) / kmPerDegLng,
      center.lat + (radiusKm * Math.sin(a)) / kmPerDegLat,
    ]);
  }
  ring.push(ring[0] as [number, number]);
  return ring;
}
