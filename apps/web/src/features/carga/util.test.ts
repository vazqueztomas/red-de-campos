import { describe, expect, it } from 'vitest';
import { fitWithin } from './image-compress';
import { campanaDefault, hoyISO, isFechaValida, parseNum, ringAreaHa } from './util';

describe('util', () => {
  it('hoyISO usa la fecha local', () => {
    expect(hoyISO(new Date(2026, 2, 5, 23, 59))).toBe('2026-03-05');
  });
  it('parseNum acepta coma y detecta basura', () => {
    expect(parseNum('12,5')).toBe(12.5);
    expect(parseNum('  ')).toBeNull();
    expect(parseNum('abc')).toBeNaN();
  });
  it('isFechaValida rechaza fechas imposibles', () => {
    expect(isFechaValida('2026-02-30')).toBe(false);
    expect(isFechaValida('2026-02-28')).toBe(true);
  });
  it('campanaDefault arranca en julio', () => {
    expect(campanaDefault(new Date(2026, 5, 30))).toBe('2025/26');
    expect(campanaDefault(new Date(2026, 6, 1))).toBe('2026/27');
  });
  it('ringAreaHa calcula ~100 ha para un cuadrado de 1 km', () => {
    const lat = -33.9;
    const dLat = 1000 / 111_320;
    const dLng = 1000 / (111_320 * Math.cos((lat * Math.PI) / 180));
    const ring = [
      [-60, lat],
      [-60 + dLng, lat],
      [-60 + dLng, lat + dLat],
      [-60, lat + dLat],
      [-60, lat],
    ];
    expect(ringAreaHa(ring)).toBeGreaterThan(98);
    expect(ringAreaHa(ring)).toBeLessThan(102);
  });
  it('fitWithin limita el lado mayor a 1600 y no agranda', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
