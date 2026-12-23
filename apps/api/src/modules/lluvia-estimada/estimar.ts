import { addDays } from '../clima/series';

/** Estación con su serie de lluvia (mm por fecha `YYYY-MM-DD`). */
export interface EstacionSerie {
  id: string;
  lat: number;
  lng: number;
  mm: Map<string, number>;
}

/** Hasta qué distancia se interpola con estaciones; más lejos se usa el satélite. */
export const MAX_KM_ESTACION = 40;
/** Desde esta distancia se avisa al usuario que la estación queda lejos. */
export const KM_ESTACION_LEJANA = 25;
/** Una estación más lejos que 2 × la más cercana (+10 km) no entra: la lluvia es muy local. */
const FACTOR_CERCANA = 2;
const HOLGURA_KM = 10;
export const K_VECINAS = 3;
/** Ventana (días) con la que se juzga si una estación funciona. */
const VENTANA = 30;
const MIN_DIAS_VENTANA = 20;
/** Una estación con más de esto en 30 días tiene el sensor roto (el récord argentino es menor). */
const MAX_MM_VENTANA = 700;
/** Vecinas que se usan para decir que una estación en cero está muerta. */
const RADIO_VECINAS_KM = 100;
const MIN_MM_VECINAS = 15;

export function distanciaKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** Suma de los 30 días que terminan en `fecha` y cuántos de esos días tienen dato. */
function ventana(e: EstacionSerie, fecha: string) {
  let suma = 0;
  let dias = 0;
  for (let i = 0; i < VENTANA; i++) {
    const v = e.mm.get(addDays(fecha, -i));
    if (v != null) {
      suma += v;
      dias++;
    }
  }
  return { suma, dias };
}

/**
 * Estaciones confiables para `fecha`: con dato ese día, sin sensor roto (más de 700 mm en 30
 * días) y que no estén "muertas" (cero absoluto en 30 días mientras las vecinas cercanas
 * registraron lluvia). El backtest de dic 2026 mostró de las dos clases en la red de INTA.
 */
export function estacionesValidas(todas: EstacionSerie[], fecha: string): EstacionSerie[] {
  const ventanas = new Map(todas.map((e) => [e.id, ventana(e, fecha)]));
  const sinRotas = todas.filter((e) => {
    const w = ventanas.get(e.id)!;
    return w.dias < MIN_DIAS_VENTANA || w.suma <= MAX_MM_VENTANA;
  });
  return sinRotas.filter((e) => {
    if (!e.mm.has(fecha)) return false;
    const w = ventanas.get(e.id)!;
    if (w.dias < MIN_DIAS_VENTANA || w.suma > 0) return true;
    const vecinas = sinRotas.filter(
      (o) =>
        o.id !== e.id &&
        ventanas.get(o.id)!.dias >= MIN_DIAS_VENTANA &&
        distanciaKm(e.lat, e.lng, o.lat, o.lng) <= RADIO_VECINAS_KM,
    );
    if (vecinas.length === 0) return true;
    const sumas = vecinas.map((o) => ventanas.get(o.id)!.suma).sort((a, b) => a - b);
    const mediana = sumas[Math.floor(sumas.length / 2)];
    return mediana < MIN_MM_VECINAS;
  });
}

export interface EstimacionEstaciones {
  mm: number;
  /** Estaciones usadas y rango de distancia (km) al punto. */
  estaciones: number;
  distanciaMinKm: number;
  distanciaMaxKm: number;
}

/**
 * Promedio ponderado por 1/d² de hasta `K_VECINAS` estaciones a ≤ 40 km, sin las que estén
 * mucho más lejos que la más cercana.
 */
export function estimarConEstaciones(
  punto: { lat: number; lng: number },
  fecha: string,
  todas: EstacionSerie[],
): EstimacionEstaciones | null {
  const cerca = estacionesValidas(todas, fecha)
    .map((e) => ({ e, km: distanciaKm(punto.lat, punto.lng, e.lat, e.lng) }))
    .filter((c) => c.km <= MAX_KM_ESTACION)
    .sort((a, b) => a.km - b.km);
  if (cerca.length === 0) return null;
  const tope = cerca[0].km * FACTOR_CERCANA + HOLGURA_KM;
  cerca.splice(K_VECINAS);
  while (cerca[cerca.length - 1].km > tope) cerca.pop();
  let num = 0;
  let den = 0;
  for (const c of cerca) {
    const w = 1 / Math.max(c.km, 1) ** 2;
    num += w * (c.e.mm.get(fecha) ?? 0);
    den += w;
  }
  return {
    mm: Math.round((num / den) * 10) / 10,
    estaciones: cerca.length,
    distanciaMinKm: Math.round(cerca[0].km),
    distanciaMaxKm: Math.round(cerca[cerca.length - 1].km),
  };
}
