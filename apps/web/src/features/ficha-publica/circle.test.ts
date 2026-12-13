import { describe, expect, it } from 'vitest';
import { APROX_RADIUS_M, circlePolygon } from './circle';

function haversine(a: [number, number], b: { lat: number; lng: number }) {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(a[1] - b.lat);
  const dLng = rad(a[0] - b.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(b.lat)) * Math.cos(rad(a[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

describe('circlePolygon', () => {
  const center = { lat: -33.89, lng: -60.57 };
  const poly = circlePolygon(center);
  const ring = poly.geometry.coordinates[0]!;

  it('es un anillo cerrado', () => {
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring.length).toBe(65);
  });

  it('todos los vértices están al radio pedido (±1%)', () => {
    for (const v of ring) {
      const d = haversine(v, center);
      expect(d).toBeGreaterThan(APROX_RADIUS_M * 0.99);
      expect(d).toBeLessThan(APROX_RADIUS_M * 1.01);
    }
  });
});
