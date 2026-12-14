import { z } from 'zod';
import { UuidSchema } from './ids';

/**
 * Planificación de recorridos (p. ej. muestreo de suelo). Es lógica pura y sin red: corre en el
 * navegador, así que funciona también sin señal. Distancia en línea recta (haversine) corregida
 * por un factor de rodeo; no usa ningún servicio de rutas ni tiene costo.
 */

/** Item de `GET /v1/me/recorrido/campos`: un campo al que tengo acceso vigente, con ubicación real. */
export const RecorridoCampoDto = z.object({
  id: UuidSchema,
  name: z.string(),
  localidad: z.string(),
  area1Name: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  role: z.enum(['responsable', 'editor', 'lector']),
  /** Vencimiento del acceso (ISO) o null si no vence. */
  expiresAt: z.string().nullable(),
  /** Lluvia cargada a mano en los últimos `dias` días (null si no hay ninguna carga). */
  lluviaMm: z.number().nullable(),
  /** Fecha (YYYY-MM-DD) de la última lluvia cargada dentro de la ventana, si hubo. */
  ultimaLluvia: z.string().nullable(),
});
export type RecorridoCampoDto = z.infer<typeof RecorridoCampoDto>;

export const RecorridoCamposQuery = z.object({
  dias: z.coerce.number().int().min(1).max(30).default(5),
});
export type RecorridoCamposQuery = z.infer<typeof RecorridoCamposQuery>;

export interface Punto {
  lat: number;
  lng: number;
}

export interface Parada extends Punto {
  id: string;
  /** Lluvia reciente en mm (null = sin dato). */
  mm?: number | null;
  /** Días hasta que vence mi acceso (null o ausente = no vence). */
  venceEnDias?: number | null;
}

export interface PlanOpts {
  /** Desde dónde sale la persona (ubicación actual o punto fijo). Sin esto se elige la mejor primera parada. */
  inicio?: Punto | null;
  /** Desde cuántos mm recientes un campo cuenta como "mojado" y va al final. Default 20. */
  mojadoMm?: number;
  /** Un acceso que vence dentro de estos días va primero. Default 7. */
  urgenteDias?: number;
}

export interface Tramo {
  id: string;
  /** Distancia desde la parada anterior (o desde el inicio), en km de ruta estimados. */
  km: number;
  minutos: number;
}

export interface Plan {
  orden: string[];
  tramos: Tramo[];
  totalKm: number;
  totalMinutos: number;
}

export const FACTOR_RODEO = 1.3;
export const VELOCIDAD_KMH = 60;
export const MOJADO_MM_DEFAULT = 20;
export const URGENTE_DIAS_DEFAULT = 7;

const R_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** Distancia en línea recta (km) entre dos puntos. */
export function haversineKm(a: Punto, b: Punto): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Km de ruta estimados (línea recta × factor de rodeo). */
export const rutaKm = (a: Punto, b: Punto) => haversineKm(a, b) * FACTOR_RODEO;

export const minutosPara = (km: number) => Math.round((km / VELOCIDAD_KMH) * 60);

const r1 = (n: number) => Math.round(n * 10) / 10;

function largo(path: Punto[]): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += haversineKm(path[i - 1]!, path[i]!);
  return s;
}

/** Vecino más cercano desde `desde` (punto fijo, no entra en el resultado) + mejora 2-opt. */
function ordenarDesde(desde: Punto, pts: Parada[]): Parada[] {
  const rest = [...pts];
  const path: Parada[] = [];
  let cur = desde;
  while (rest.length) {
    let best = 0;
    let bestD = Number.POSITIVE_INFINITY;
    rest.forEach((p, i) => {
      const d = haversineKm(cur, p);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    const [next] = rest.splice(best, 1);
    path.push(next!);
    cur = next!;
  }
  return dosOpt(desde, path);
}

function dosOpt(desde: Punto, path: Parada[]): Parada[] {
  const n = path.length;
  if (n < 3) return path;
  let best = [...path];
  let bestLen = largo([desde, ...best]);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const cand = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const len = largo([desde, ...cand]);
        if (len < bestLen - 1e-9) {
          best = cand;
          bestLen = len;
          improved = true;
        }
      }
    }
  }
  return best;
}

/** Sin punto de partida: prueba cada parada como primera y se queda con el recorrido más corto. */
function ordenarLibre(pts: Parada[]): Parada[] {
  if (pts.length <= 1) return pts;
  let best: Parada[] = pts;
  let bestLen = Number.POSITIVE_INFINITY;
  for (const first of pts) {
    const resto = pts.filter((p) => p !== first);
    const cand = [first, ...ordenarDesde(first, resto)];
    const len = largo(cand);
    if (len < bestLen) {
      bestLen = len;
      best = cand;
    }
  }
  return best;
}

/**
 * Orden sugerido de visita. Reglas, en este orden:
 * 1. Primero los campos cuyo acceso vence pronto (si no, se pierde la oportunidad).
 * 2. Después los secos (poca o ninguna lluvia reciente), encadenados por cercanía.
 * 3. Al final los mojados (lluvia reciente ≥ `mojadoMm`): el suelo está húmedo y conviene dar tiempo.
 * Dentro de cada grupo se minimiza la distancia total (vecino más cercano + 2-opt).
 */
export function planificarRecorrido(paradas: Parada[], opts: PlanOpts = {}): Plan {
  const mojadoMm = opts.mojadoMm ?? MOJADO_MM_DEFAULT;
  const urgenteDias = opts.urgenteDias ?? URGENTE_DIAS_DEFAULT;
  const urgentes: Parada[] = [];
  const secos: Parada[] = [];
  const mojados: Parada[] = [];
  for (const p of paradas) {
    if (p.venceEnDias != null && p.venceEnDias <= urgenteDias) urgentes.push(p);
    else if ((p.mm ?? 0) >= mojadoMm) mojados.push(p);
    else secos.push(p);
  }

  const orden: Parada[] = [];
  let pos: Punto | null = opts.inicio ?? null;
  for (const grupo of [urgentes, secos, mojados]) {
    if (!grupo.length) continue;
    const sub = pos ? ordenarDesde(pos, grupo) : ordenarLibre(grupo);
    orden.push(...sub);
    pos = sub[sub.length - 1] ?? pos;
  }
  return medirOrden(orden, opts.inicio ?? null);
}

/** Calcula tramos y totales de un orden dado (también sirve después de reordenar a mano). */
export function medirOrden(orden: Parada[], inicio: Punto | null = null): Plan {
  const tramos: Tramo[] = [];
  let prev: Punto | null = inicio;
  let totalKm = 0;
  for (const p of orden) {
    const km = prev ? rutaKm(prev, p) : 0;
    tramos.push({ id: p.id, km: r1(km), minutos: minutosPara(km) });
    totalKm += km;
    prev = p;
  }
  return {
    orden: orden.map((p) => p.id),
    tramos,
    totalKm: r1(totalKm),
    totalMinutos: minutosPara(totalKm),
  };
}

/** Link para abrir el recorrido en Google Maps (hasta 9 paradas intermedias; sin cuenta ni clave). */
export function linkGoogleMaps(orden: Punto[], inicio?: Punto | null): string | null {
  const pts = inicio ? [inicio, ...orden] : orden;
  if (pts.length < 2) return null;
  const fmt = (p: Punto) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
  const params = new URLSearchParams({ api: '1', travelmode: 'driving' });
  params.set('origin', fmt(pts[0]!));
  params.set('destination', fmt(pts[pts.length - 1]!));
  const mid = pts.slice(1, -1).slice(0, 9);
  if (mid.length) params.set('waypoints', mid.map(fmt).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
