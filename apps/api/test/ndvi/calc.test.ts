import { describe, expect, it } from 'vitest';
import { type Grilla, ndviDeLote, offsetDe, puntoEnAnillo } from '../../src/modules/ndvi/calc';
import { lngLatAUtm, zonaDeEpsg } from '../../src/modules/ndvi/utm';

function grilla(w: number, h: number, f: (c: number, r: number) => number, res = 10): Grilla {
  const data = new Uint16Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) data[r * w + c] = f(c, r);
  return { data, width: w, height: h, x0: 1000, y0: 2000, res };
}

// Cuadrado de 40 m x 40 m: cubre 4x4 píxeles de 10 m
const ANILLO: [number, number][] = [
  [1000, 2000],
  [1040, 2000],
  [1040, 1960],
  [1000, 1960],
  [1000, 2000],
];

describe('ndviDeLote', () => {
  it('promedia el NDVI de los píxeles limpios y descuenta el corrimiento de 1000', () => {
    const red = grilla(6, 6, () => 1000 + 500);
    const nir = grilla(6, 6, () => 1000 + 4000);
    const scl = grilla(3, 3, () => 4, 20);
    const r = ndviDeLote(red, nir, scl, ANILLO, 1000);
    expect(r.pixeles).toBe(16);
    expect(r.validoPct).toBe(100);
    expect(r.ndvi).toBeCloseTo((4000 - 500) / (4000 + 500), 3);
  });

  it('sin corrimiento (escenas viejas) usa los valores crudos', () => {
    const r = ndviDeLote(
      grilla(6, 6, () => 1000),
      grilla(6, 6, () => 3000),
      grilla(3, 3, () => 5, 20),
      ANILLO,
      0,
    );
    expect(r.ndvi).toBeCloseTo(0.5, 3);
    expect(offsetDe('2021-06-01')).toBe(0);
    expect(offsetDe('2026-12-01')).toBe(1000);
  });

  it('descarta nubes y sombras: con la mitad tapada igual promedia, con más no', () => {
    const red = grilla(6, 6, () => 1500);
    const nir = grilla(6, 6, () => 5000);
    // SCL de 20 m: la columna 0 (20 m de 40) es nube
    const mitad = ndviDeLote(
      red,
      nir,
      grilla(3, 3, (c) => (c === 0 ? 9 : 4), 20),
      ANILLO,
      1000,
    );
    expect(mitad.validoPct).toBe(50);
    expect(mitad.ndvi).not.toBeNull();
    const poco = ndviDeLote(
      red,
      nir,
      grilla(3, 3, (c) => (c <= 1 ? 9 : 4), 20),
      ANILLO,
      1000,
    );
    expect(poco.validoPct).toBe(0);
    expect(poco.ndvi).toBeNull();
  });

  it('ignora lo que cae fuera del contorno y los píxeles sin dato', () => {
    const red = grilla(6, 6, (c, r) => (c === 0 && r === 0 ? 0 : 1500));
    const nir = grilla(6, 6, () => 5000);
    const r = ndviDeLote(
      red,
      nir,
      grilla(3, 3, () => 4, 20),
      ANILLO,
      1000,
    );
    expect(r.pixeles).toBe(16);
    expect(r.validoPct).toBe(93.75);
  });
});

describe('puntoEnAnillo', () => {
  it('distingue adentro y afuera', () => {
    expect(puntoEnAnillo([1020, 1980], ANILLO)).toBe(true);
    expect(puntoEnAnillo([1100, 1980], ANILLO)).toBe(false);
  });
});

describe('UTM', () => {
  it('meridiano central en el ecuador', () => {
    const [e, n] = lngLatAUtm(-63, 0, { zona: 20, sur: true });
    expect(e).toBeCloseTo(500000, 3);
    expect(n).toBeCloseTo(10000000, 3);
  });

  it('coincide con la fórmula de Redfearn (París 31N y Pergamino 20S)', () => {
    const [e, n] = lngLatAUtm(2.2945, 48.8584, { zona: 31, sur: false });
    expect(e).toBeCloseTo(448252.0014, 2);
    expect(n).toBeCloseTo(5411954.9103, 2);
    const [es, ns] = lngLatAUtm(-60.57, -33.89, { zona: 20, sur: true });
    expect(es).toBeCloseTo(724719.755, 2);
    expect(ns).toBeCloseTo(10000000 - 3752617.6224, 2);
  });

  it('zona desde el EPSG', () => {
    expect(zonaDeEpsg(32720)).toEqual({ zona: 20, sur: true });
    expect(zonaDeEpsg(32614)).toEqual({ zona: 14, sur: false });
    expect(zonaDeEpsg(4326)).toBeNull();
  });
});
