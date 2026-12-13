import { describe, expect, it } from 'vitest';
import { campanaDe } from '../src/campana';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('campanaDe (inicio en julio, AR)', () => {
  it.each([
    ['2026-06-30', '2025/26'],
    ['2026-07-01', '2026/27'],
    ['2026-07-02', '2026/27'],
    ['2026-01-01', '2025/26'],
    ['2026-12-31', '2026/27'],
    ['2027-06-30', '2026/27'],
    ['2027-07-01', '2027/28'],
  ])('%s → %s', (fecha, esperada) => {
    expect(campanaDe(d(fecha), 7)).toBe(esperada);
  });

  it('cruce de siglo: 1999-07-01 → 1999/00 y 2099-12-31 → 2099/00', () => {
    expect(campanaDe(d('1999-07-01'), 7)).toBe('1999/00');
    expect(campanaDe(d('2099-12-31'), 7)).toBe('2099/00');
  });

  it('el fin del año calendario no corta la campaña', () => {
    expect(campanaDe(d('2026-12-31'), 7)).toBe(campanaDe(d('2027-01-01'), 7));
  });
});

describe('campanaDe con inicio en enero', () => {
  it('la campaña es el año calendario', () => {
    expect(campanaDe(d('2026-01-01'), 1)).toBe('2026');
    expect(campanaDe(d('2026-12-31'), 1)).toBe('2026');
    expect(campanaDe(d('2027-01-01'), 1)).toBe('2027');
  });
});

describe('campanaDe con otros inicios', () => {
  it('inicio en septiembre', () => {
    expect(campanaDe(d('2026-08-31'), 9)).toBe('2025/26');
    expect(campanaDe(d('2026-09-01'), 9)).toBe('2026/27');
  });

  it('inicio en diciembre', () => {
    expect(campanaDe(d('2026-11-30'), 12)).toBe('2025/26');
    expect(campanaDe(d('2026-12-01'), 12)).toBe('2026/27');
  });
});

describe('campanaDe: entradas', () => {
  it('acepta fecha como string YYYY-MM-DD', () => {
    expect(campanaDe('2026-06-30', 7)).toBe('2025/26');
  });

  it('usa la fecha UTC (no depende de la zona horaria del servidor)', () => {
    expect(campanaDe(new Date('2026-07-01T00:00:00Z'), 7)).toBe('2026/27');
  });

  it('inicio fuera de 1-12 → error', () => {
    expect(() => campanaDe(d('2026-01-01'), 0)).toThrow();
    expect(() => campanaDe(d('2026-01-01'), 13)).toThrow();
    expect(() => campanaDe(d('2026-01-01'), 7.5)).toThrow();
  });

  it('fecha inválida → error', () => {
    expect(() => campanaDe(new Date('x'), 7)).toThrow();
  });
});
