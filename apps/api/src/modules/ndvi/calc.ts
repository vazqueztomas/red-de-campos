import type { NdviNivel } from '@campos/shared/ndvi';
import { nivelNdvi } from '@campos/shared/ndvi';

/** Cuenta de NDVI sobre un lote a partir de ventanas de las bandas B04 (rojo), B08 (NIR) y SCL. */

/** Un recorte de raster: píxeles por filas, con el borde superior izquierdo en UTM. */
export interface Grilla {
  data: ArrayLike<number>;
  width: number;
  height: number;
  /** UTM (m) del borde izquierdo y superior de la ventana. */
  x0: number;
  y0: number;
  /** Tamaño del píxel (m). */
  res: number;
}

export type Punto = [number, number];

/** SCL de Sentinel-2: 4 vegetación y 5 suelo desnudo son datos limpios; el resto se descarta. */
const SCL_LIMPIO = new Set([4, 5]);
/** 3 sombra de nube, 8-10 nube, 11 nieve: cuentan como "tapado" para el porcentaje de nubes. */
const SCL_TAPADO = new Set([3, 8, 9, 10, 11]);
/** Con menos de esto del lote limpio, el promedio no representa al lote. */
export const MIN_VALIDO_PCT = 50;
/** Desde el baseline 04.00 (25/01/2022) los números digitales llevan un corrimiento de 1000. */
export const BASELINE_04 = '2022-01-25';

export function offsetDe(fecha: string): number {
  return fecha >= BASELINE_04 ? 1000 : 0;
}

export function puntoEnAnillo([x, y]: Punto, anillo: Punto[]): boolean {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i]!;
    const [xj, yj] = anillo[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function valorEn(g: Grilla, x: number, y: number): number | null {
  const col = Math.floor((x - g.x0) / g.res);
  const row = Math.floor((g.y0 - y) / g.res);
  if (col < 0 || row < 0 || col >= g.width || row >= g.height) return null;
  return g.data[row * g.width + col] ?? null;
}

export interface ResultadoNdvi {
  /** Promedio sobre los píxeles limpios; null si hay muy poco lote limpio. */
  ndvi: number | null;
  validoPct: number;
  /** Píxeles del lote con centro adentro. */
  pixeles: number;
}

/**
 * Promedia el NDVI de los píxeles cuyo centro cae dentro del contorno (UTM) y que la capa SCL
 * marca como vegetación o suelo. `offset`: corrimiento de reflectancia de la escena.
 */
export function ndviDeLote(
  red: Grilla,
  nir: Grilla,
  scl: Grilla,
  anillo: Punto[],
  offset: number,
): ResultadoNdvi {
  let pixeles = 0;
  let limpios = 0;
  let suma = 0;
  for (let row = 0; row < red.height; row++) {
    const y = red.y0 - (row + 0.5) * red.res;
    for (let col = 0; col < red.width; col++) {
      const x = red.x0 + (col + 0.5) * red.res;
      if (!puntoEnAnillo([x, y], anillo)) continue;
      pixeles++;
      const clase = valorEn(scl, x, y);
      if (clase === null || !SCL_LIMPIO.has(clase)) continue;
      const r = red.data[row * red.width + col] ?? 0;
      const n = valorEn(nir, x, y) ?? 0;
      if (r === 0 || n === 0) continue; // sin dato
      const rr = Math.max(0, r - offset);
      const nn = Math.max(0, n - offset);
      if (rr + nn === 0) continue;
      limpios++;
      suma += (nn - rr) / (nn + rr);
    }
  }
  if (pixeles === 0) return { ndvi: null, validoPct: 0, pixeles: 0 };
  const validoPct = Math.round((limpios / pixeles) * 10000) / 100;
  const ndvi =
    validoPct >= MIN_VALIDO_PCT && limpios > 0
      ? Math.round((suma / limpios) * 10000) / 10000
      : null;
  return { ndvi, validoPct, pixeles };
}

export interface CeldaNdvi {
  /** UTM (m) del borde izquierdo y superior. */
  x0: number;
  y0: number;
  ndvi: number;
}

export interface MapaNdviCalc {
  celdas: CeldaNdvi[];
  /** Lado de la celda (m). */
  lado: number;
  ndvi: number | null;
  validoPct: number;
  distribucion: Record<NdviNivel, number>;
}

/**
 * Igual que `ndviDeLote` pero sin promediar todo: agrupa los píxeles limpios en celdas (de a
 * `factor`×`factor` píxeles, el menor que deje `maxCeldas` o menos) y devuelve el NDVI de cada una.
 * Las celdas sin ningún píxel limpio no salen.
 */
export function mapaNdviDeLote(
  red: Grilla,
  nir: Grilla,
  scl: Grilla,
  anillo: Punto[],
  offset: number,
  maxCeldas = 2500,
): MapaNdviCalc {
  const dentro: { col: number; row: number; v: number | null }[] = [];
  for (let row = 0; row < red.height; row++) {
    const y = red.y0 - (row + 0.5) * red.res;
    for (let col = 0; col < red.width; col++) {
      const x = red.x0 + (col + 0.5) * red.res;
      if (!puntoEnAnillo([x, y], anillo)) continue;
      let v: number | null = null;
      const clase = valorEn(scl, x, y);
      const r = red.data[row * red.width + col] ?? 0;
      const n = valorEn(nir, x, y) ?? 0;
      if (clase !== null && SCL_LIMPIO.has(clase) && r !== 0 && n !== 0) {
        const rr = Math.max(0, r - offset);
        const nn = Math.max(0, n - offset);
        if (rr + nn > 0) v = (nn - rr) / (nn + rr);
      }
      dentro.push({ col, row, v });
    }
  }
  const vacio = { celdas: [], lado: red.res, ndvi: null, validoPct: 0 };
  const distribucion: Record<NdviNivel, number> = { suelo: 0, bajo: 0, medio: 0, alto: 0 };
  if (dentro.length === 0) return { ...vacio, distribucion };
  const factor = Math.max(1, Math.ceil(Math.sqrt(dentro.length / maxCeldas)));
  const cubetas = new Map<string, { bc: number; br: number; suma: number; n: number }>();
  let limpios = 0;
  let total = 0;
  const niveles: Record<NdviNivel, number> = { suelo: 0, bajo: 0, medio: 0, alto: 0 };
  for (const p of dentro) {
    if (p.v === null) continue;
    limpios++;
    total += p.v;
    niveles[nivelNdvi(p.v)]++;
    const bc = Math.floor(p.col / factor);
    const br = Math.floor(p.row / factor);
    const k = `${bc}:${br}`;
    const c = cubetas.get(k);
    if (c) {
      c.suma += p.v;
      c.n++;
    } else cubetas.set(k, { bc, br, suma: p.v, n: 1 });
  }
  const lado = factor * red.res;
  const celdas = [...cubetas.values()].map((c) => ({
    x0: red.x0 + c.bc * lado,
    y0: red.y0 - c.br * lado,
    ndvi: Math.round((c.suma / c.n) * 1000) / 1000,
  }));
  if (limpios > 0) {
    for (const k of Object.keys(niveles) as NdviNivel[]) {
      distribucion[k] = Math.round((niveles[k] / limpios) * 1000) / 10;
    }
  }
  const validoPct = Math.round((limpios / dentro.length) * 10000) / 100;
  return {
    celdas,
    lado,
    ndvi:
      validoPct >= MIN_VALIDO_PCT && limpios > 0
        ? Math.round((total / limpios) * 10000) / 10000
        : null,
    validoPct,
    distribucion,
  };
}

export { SCL_TAPADO };
