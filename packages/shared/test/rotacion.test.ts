import { describe, expect, it } from 'vitest';
import { armarRotacion } from '../src/rotacion';

const c = (campana: string, cultivo: string) => ({ id: `${campana}-${cultivo}`, campana, cultivo });

describe('armarRotacion', () => {
  it('separa antecesor, actual y siguiente según la campaña en curso', () => {
    const r = armarRotacion(
      [c('2023/24', 'Trigo'), c('2024/25', 'Maíz'), c('2025/26', 'Soja'), c('2026/27', 'Trigo')],
      '2025/26',
    );
    expect(r.actuales.map((x) => x.cultivo)).toEqual(['Soja']);
    expect(r.antecesor.map((x) => x.cultivo)).toEqual(['Maíz']);
    expect(r.antecesores.map((x) => x.campana)).toEqual(['2024/25', '2023/24']);
    expect(r.siguiente.map((x) => x.cultivo)).toEqual(['Trigo']);
    expect(r.repetidos).toEqual([]);
  });

  it('el antecesor es la última campaña con datos aunque haya huecos; doble cultivo agrupa', () => {
    const r = armarRotacion(
      [c('2021/22', 'Soja'), c('2021/22', 'Trigo'), c('2025/26', 'Maíz')],
      '2025/26',
    );
    expect(r.antecesor.map((x) => x.cultivo).sort()).toEqual(['Soja', 'Trigo']);
    expect(r.siguiente).toEqual([]);
  });

  it('avisa cultivos repetidos en campañas consecutivas', () => {
    const r = armarRotacion([c('2024/25', 'Soja'), c('2025/26', 'soja')], '2025/26');
    expect(r.repetidos).toEqual(['soja']);
  });
});
