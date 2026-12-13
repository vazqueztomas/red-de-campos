import { describe, expect, it } from 'vitest';
import { jitter } from '../../src/modules/campos/public-location';

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const P = { lat: -33.89, lng: -60.57 };

describe('jitter', () => {
  it('desplaza entre 1 y 3 km para 2000 muestras', () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 2000; i++) {
      const d = haversineM(P, jitter(P, rng));
      // haversine esférico difiere hasta ~0,3 % del cálculo esferoidal; el chequeo estricto está en create.test.ts
      expect(d).toBeGreaterThan(985);
      expect(d).toBeLessThan(3015);
    }
  });

  it('con rng fijo es determinístico (el rng se inyecta)', () => {
    expect(jitter(P, () => 0.25)).toEqual(jitter(P, () => 0.25));
  });

  it('rng=0 → ~1 km; rng→1 → ~3 km', () => {
    expect(
      haversineM(
        P,
        jitter(P, () => 0),
      ),
    ).toBeCloseTo(1000, -2);
    expect(
      haversineM(
        P,
        jitter(P, () => 0.999999),
      ),
    ).toBeCloseTo(3000, -2);
  });

  it('la distancia es uniforme entre 1 y 3 km (no se concentra en el centro)', () => {
    const rng = mulberry32(7);
    const ds = Array.from({ length: 4000 }, () => haversineM(P, jitter(P, rng)));
    const cerca = ds.filter((d) => d < 2000).length / ds.length;
    expect(cerca).toBeGreaterThan(0.45);
    expect(cerca).toBeLessThan(0.55);
  });

  it('el rumbo cubre las cuatro direcciones', () => {
    const rng = mulberry32(3);
    const dirs = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const j = jitter(P, rng);
      dirs.add(`${j.lat > P.lat ? 'N' : 'S'}${j.lng > P.lng ? 'E' : 'O'}`);
    }
    expect(dirs.size).toBe(4);
  });
});
