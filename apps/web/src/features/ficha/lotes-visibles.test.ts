import type { Ficha } from '@campos/shared/ficha';
import { describe, expect, it } from 'vitest';
import { nombreSerie } from './lluvia-chart';
import { lotesVisibles } from './tabs';

const lote = (id: string, isDefault: boolean, cultivos = 0) => ({
  id,
  isDefault,
  cultivosActuales: Array.from({ length: cultivos }),
});
const fx = (lotes: ReturnType<typeof lote>[], analisis: string[] = []) =>
  ({ lotes, ultimoAnalisisPorLote: analisis.map((loteId) => ({ loteId })) }) as unknown as Ficha;

describe('lotesVisibles', () => {
  it('oculta el lote por defecto vacío cuando hay lotes reales', () => {
    const f = fx([lote('g', true), lote('a', false)]);
    expect(lotesVisibles(f).map((l) => l.id)).toEqual(['a']);
  });
  it('lo muestra si es el único o si tiene cultivo o análisis', () => {
    expect(lotesVisibles(fx([lote('g', true)]))).toHaveLength(1);
    expect(lotesVisibles(fx([lote('g', true, 1), lote('a', false)]))).toHaveLength(2);
    expect(lotesVisibles(fx([lote('g', true), lote('a', false)], ['g']))).toHaveLength(2);
  });
});

describe('nombreSerie', () => {
  const t = (k: string, v?: Record<string, string | number>) => `${k}${v ? JSON.stringify(v) : ''}`;
  const s = (id: string | null) => ({ pluviometroId: id }) as never;
  it('usa el nombre real del pluviómetro y cae al número', () => {
    expect(nombreSerie(s('p1'), 1, t, { p1: 'QA Casa' })).toBe('QA Casa');
    expect(nombreSerie(s('p2'), 1, t, {})).toContain('seriePluviometro');
  });
});
