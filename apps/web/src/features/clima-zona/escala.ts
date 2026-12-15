import type { PeriodoZona } from '@campos/shared/lluvias-zona';

/** Cortes de la escala de colores (mm) según el período: 7 días llueve poco, una campaña mucho. */
export const CORTES: Record<PeriodoZona, number[]> = {
  '7d': [2, 10, 25, 50],
  '30d': [10, 30, 60, 100],
  campana: [100, 250, 500, 800],
};

/** Azules de menos a más lluvia (5 tramos). */
export const COLORES = ['#dbe9f6', '#a3c9e8', '#5b9fd3', '#2b6fb3', '#143f7a'];

export function colorDe(mm: number, periodo: PeriodoZona): string {
  const i = CORTES[periodo].findIndex((c) => mm < c);
  return COLORES[i === -1 ? COLORES.length - 1 : i]!;
}

export function etiquetasDe(periodo: PeriodoZona): string[] {
  const c = CORTES[periodo];
  return [`< ${c[0]}`, `${c[0]}–${c[1]}`, `${c[1]}–${c[2]}`, `${c[2]}–${c[3]}`, `> ${c[3]}`];
}
