import { describe, expect, it } from 'vitest';
import { addDays, type DiaCombinado } from '../../src/modules/clima/series';
import {
  calcCampana,
  calcCiclo,
  calcNormal,
  campanaDesplazada,
  type DiasMap,
  mesesDe,
  rangoCampana,
} from '../../src/modules/comparar/calc';

const dia = (fecha: string, est: number | null, pluv: number | null = null): DiaCombinado => ({
  fecha,
  estimadaMm: est,
  pluviometroMm: pluv,
  tmax: null,
  tmin: null,
  humedadSuperficial: null,
  humedadRaices: null,
});

function llenar(desde: string, hasta: string, est: number, pluv: Record<string, number> = {}) {
  const m: DiasMap = new Map();
  for (let f = desde; f <= hasta; f = addDays(f, 1)) m.set(f, dia(f, est, pluv[f] ?? null));
  return m;
}

describe('campañas', () => {
  it('rango y meses de una campaña que empieza en julio', () => {
    expect(rangoCampana('2025/26', 7)).toEqual({ desde: '2025-07-01', hasta: '2026-06-30' });
    expect(mesesDe('2025/26', 7)[0]).toBe('2025-07');
    expect(mesesDe('2025/26', 7)[11]).toBe('2026-06');
    expect(campanaDesplazada('2025/26', 2, 7)).toBe('2023/24');
  });

  it('con inicio en enero la campaña es el año', () => {
    expect(rangoCampana('2026', 1)).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' });
    expect(campanaDesplazada('2026', 1, 1)).toBe('2025');
  });
});

describe('calcCampana', () => {
  it('suma, marca estimados y corta el acumulado en hoy (campaña parcial)', () => {
    const dias = llenar('2025-07-01', '2026-06-30', 1, { '2025-07-02': 10 });
    const c = calcCampana('2025/26', dias, 7, '2025-08-05');
    expect(c.parcial).toBe(true);
    expect(c.acumulado).toHaveLength(36);
    // 35 días estimados de 1 mm + 1 día cargado de 10 mm
    expect(c.totalMm).toBe(35 - 0 + 10 - 0);
    expect(c.diasEstimados).toBe(35);
    expect(c.diasConDato).toBe(36);
    expect(c.mensual[0]).toEqual({ mes: '2025-07', mm: 40 });
    expect(c.mensual[2].mm).toBeNull(); // septiembre: futuro
  });

  it('sin datos: total null', () => {
    const c = calcCampana('2020/21', new Map(), 7, '2026-01-01');
    expect(c.totalMm).toBeNull();
    expect(c.parcial).toBe(false);
    expect(c.acumulado).toHaveLength(365);
  });
});

describe('calcNormal', () => {
  it('promedia campañas completas con ≥90 % de cobertura, solo con estimación', () => {
    const dias = llenar('2016-07-01', '2026-12-01', 2, { '2023-08-01': 300 });
    const cands = [0, 1, 2, 3, 4].map((i) => campanaDesplazada('2026/27', i, 7));
    const n = calcNormal(cands, dias, 7, '2026-12-01');
    // 2026/27 está en curso: se excluye; quedan 4
    expect(n?.campanas).toBe(4);
    expect(n?.totalMm).toBe(730.5); // 365 días × 2 mm; solo 2023/24 es bisiesta (732)
  });

  it('con menos de 3 campañas completas devuelve null', () => {
    const dias = llenar('2024-07-01', '2026-06-30', 2);
    expect(calcNormal(['2024/25', '2025/26'], dias, 7, '2026-12-01')).toBeNull();
  });
});

describe('calcCiclo', () => {
  it('suma los mm entre siembra y cosecha y marca si hubo estimación', () => {
    const dias = llenar('2025-10-01', '2026-04-30', 1, { '2025-10-02': 5 });
    expect(calcCiclo('2025-10-01', '2025-10-10', dias, '2026-12-01')).toEqual({
      mm: 14,
      estimado: true,
    });
  });
  it('null sin fechas o con pocos datos', () => {
    expect(calcCiclo(null, '2025-10-10', new Map(), '2026-12-01').mm).toBeNull();
    expect(calcCiclo('2025-10-01', '2025-10-10', new Map(), '2026-12-01').mm).toBeNull();
  });
});
