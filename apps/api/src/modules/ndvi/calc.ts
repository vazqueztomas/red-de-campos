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

export { SCL_TAPADO };
