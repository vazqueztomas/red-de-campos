import { describe, expect, it } from 'vitest';
import {
  distanciaKm,
  type EstacionSerie,
  estacionesValidas,
  estimarConEstaciones,
} from '../../src/modules/lluvia-estimada/estimar';

const D = (i: number) => new Date(Date.UTC(2026, 10, 20 + i)).toISOString().slice(0, 10);
const FECHA = D(29);
function est(id: string, lat: number, lng: number, f: (i: number) => number): EstacionSerie {
  return { id, lat, lng, mm: new Map(Array.from({ length: 30 }, (_, i) => [D(i), f(i)] as const)) };
}
const PERGAMINO = { lat: -33.9, lng: -60.57 };

describe('estacionesValidas', () => {
  const llueve = (i: number) => (i % 5 === 0 ? 8 : 0);
  it('descarta el sensor roto (cientos de mm en un mes)', () => {
    const rota = est('rota', -34, -60.6, () => 25);
    const ok = est('ok', -34.1, -61.1, llueve);
    expect(estacionesValidas([rota, ok], FECHA).map((e) => e.id)).toEqual(['ok']);
  });
  it('descarta la estación en cero absoluto cuando las vecinas cercanas registraron lluvia', () => {
    const muerta = est('muerta', -34, -60.6, () => 0);
    const a = est('a', -34.1, -61.1, llueve);
    const b = est('b', -33.7, -59.8, llueve);
    expect(
      estacionesValidas([muerta, a, b], FECHA)
        .map((e) => e.id)
        .sort(),
    ).toEqual(['a', 'b']);
  });
  it('conserva el cero si toda la zona estuvo seca', () => {
    const seca = est('seca', -34, -60.6, () => 0);
    const vecina = est('vecina', -34.1, -61.1, () => 0);
    expect(estacionesValidas([seca, vecina], FECHA)).toHaveLength(2);
  });
  it('sin vecinas para comparar no se descarta', () => {
    expect(estacionesValidas([est('sola', -34, -60.6, () => 0)], FECHA)).toHaveLength(1);
  });
  it('descarta a la que no tiene dato ese día', () => {
    const e = est('e', -34, -60.6, llueve);
    e.mm.delete(FECHA);
    expect(estacionesValidas([e], FECHA)).toHaveLength(0);
  });
});

describe('estimarConEstaciones', () => {
  it('pondera por 1/d² y reporta la distancia', () => {
    const a = est('a', -33.9, -60.67, (i) => (i === 29 ? 10 : 1)); // ~9 km
    const b = est('b', -33.9, -60.72, (i) => (i === 29 ? 0 : 1)); // ~14 km
    const c = est('c', -33.9, -60.85, (i) => (i === 29 ? 0 : 1)); // ~25 km
    const r = estimarConEstaciones(PERGAMINO, FECHA, [a, b, c]);
    expect(r).not.toBeNull();
    expect(r!.estaciones).toBe(3);
    expect(r!.distanciaMinKm).toBe(Math.round(distanciaKm(-33.9, -60.57, -33.9, -60.67)));
    expect(r!.mm).toBeGreaterThan(5);
    expect(r!.mm).toBeLessThan(10);
  });
  it('no promedia estaciones mucho más lejos que la más cercana', () => {
    const cerca = est('cerca', -33.9, -60.58, (i) => (i === 29 ? 10 : 1)); // ~1 km
    const media = est('media', -33.9, -60.97, (i) => (i === 29 ? 0 : 1)); // ~37 km
    const r = estimarConEstaciones(PERGAMINO, FECHA, [cerca, media]);
    expect(r!.estaciones).toBe(1);
    expect(r!.mm).toBe(10);
  });
  it('devuelve null sin estaciones a menos de 40 km', () => {
    expect(
      estimarConEstaciones(PERGAMINO, FECHA, [est('lejos', -33.9, -61.2, () => 5)]), // ~55 km
    ).toBeNull();
  });
});
