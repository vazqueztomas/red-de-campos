import { describe, expect, it } from 'vitest';
import { APROX_RADIUS_M } from '@/features/ficha-publica/circle';
import { zonasCollection } from './search-map';

describe('mapa de búsqueda', () => {
  it('dibuja una zona aproximada (polígono cerrado de ~3 km) por resultado, nunca un punto', () => {
    const c = { id: 'c1', name: 'A', ubicacionAprox: { lat: -33.9, lng: -60.5 } };
    const fc = zonasCollection([c as never]);
    expect(fc.features).toHaveLength(1);
    const g = fc.features[0]!.geometry;
    expect(g.type).toBe('Polygon');
    const ring = g.coordinates[0]!;
    expect(ring[0]).toEqual(ring.at(-1));
    const dLatM = Math.max(...ring.map((p) => Math.abs(p[1]! - -33.9))) * 111_320;
    expect(Math.round(dLatM)).toBe(APROX_RADIUS_M);
    expect(fc.features[0]!.properties).toEqual({ id: 'c1' });
  });
});
