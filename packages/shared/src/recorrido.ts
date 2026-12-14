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

/** Máximo de campos por recorrido: acota el costo del ruteo y el tamaño de la matriz. */
export const MAX_PARADAS = 12;

/**
 * Query de `GET /v1/me/recorrido/datos?ids=a,b,c&lat=..&lng=..`: los campos elegidos y, si hay, el
 * punto de salida. Es un GET para que siga funcionando en "ver como" (solo lectura).
 */
export const RecorridoDatosQuery = z
  .object({
    ids: z
      .string()
      .transform((v) => [
        ...new Set(
          v
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ])
      .pipe(z.array(UuidSchema).min(1).max(MAX_PARADAS)),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((q) => (q.lat === undefined) === (q.lng === undefined), {
    message: 'lat y lng van juntos',
  });
export type RecorridoDatosQuery = z.infer<typeof RecorridoDatosQuery>;

export const INICIO_ID = 'inicio';

export const FuenteRuta = z.enum(['arcgis', 'estimado']);
export type FuenteRuta = z.infer<typeof FuenteRuta>;

/** Distancia y tiempo de ruta de un punto al otro (ids de campo, o `inicio`). */
export const RecorridoParDto = z.object({
  desde: z.string(),
  hasta: z.string(),
  km: z.number(),
  minutos: z.number(),
  /** `arcgis`: por calles y caminos. `estimado`: línea recta con margen, no es una ruta real. */
  fuente: FuenteRuta,
});
export type RecorridoParDto = z.infer<typeof RecorridoParDto>;

export const PronosticoFuenteDto = z.object({
  nombre: z.string(),
  url: z.string(),
  licencia: z.string(),
});
export type PronosticoFuenteDto = z.infer<typeof PronosticoFuenteDto>;

export const PronosticoCampoDto = z.object({
  campoId: UuidSchema,
  /** Lluvia prevista en los próximos 3 / 7 días (null si el pronóstico no cubre el período). */
  mm3d: z.number().nullable(),
  mm7d: z.number().nullable(),
});
export type PronosticoCampoDto = z.infer<typeof PronosticoCampoDto>;

export const RecorridoDatosDto = z.object({
  pares: z.array(RecorridoParDto),
  /** Nombre del servicio de rutas usado, o null si no hay (todo es estimado). */
  rutasProveedor: z.string().nullable(),
  /** null = no hay pronóstico disponible (apagado o falló). */
  pronosticoFuente: PronosticoFuenteDto.nullable(),
  pronostico: z.array(PronosticoCampoDto),
});
export type RecorridoDatosDto = z.infer<typeof RecorridoDatosDto>;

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
  /** Lluvia prevista en los próximos 3 días, en mm (null = sin pronóstico). */
  pronosticoMm?: number | null;
}

/** Distancia y tiempo entre dos puntos del recorrido. */
export interface Enlace {
  km: number;
  minutos: number;
  fuente: FuenteRuta;
}

type ConId = Punto & { id: string };

/** Calcula el enlace entre dos puntos (con ruteo real si hay datos; si no, estimado). */
export type EnlaceFn = (a: ConId, b: ConId) => Enlace;

export interface PlanOpts {
  /** Desde dónde sale la persona (ubicación actual o punto fijo). Sin esto se elige la mejor primera parada. */
  inicio?: Punto | null;
  /** Desde cuántos mm recientes un campo cuenta como "mojado" y va al final. Default 20. */
  mojadoMm?: number;
  /** Un acceso que vence dentro de estos días va primero. Default 7. */
  urgenteDias?: number;
  /** Con esta lluvia prevista (mm en 3 días) un campo seco se visita antes que los demás. Default 10. */
  lluviaProximaMm?: number;
  /** Enlaces reales (ruteo); sin esto se estiman en línea recta. */
  enlace?: EnlaceFn;
}

/** Por qué un campo quedó en su lugar (para explicarlo en palabras simples). */
export type Motivo = 'vence' | 'antes_de_llover' | 'mojado' | null;

export interface Tramo {
  id: string;
  /** Distancia desde la parada anterior (o desde el inicio). */
  km: number;
  minutos: number;
  /** De dónde sale el dato: ruteo real o estimación en línea recta. */
  fuente: FuenteRuta;
}

export interface Plan {
  orden: string[];
  tramos: Tramo[];
  totalKm: number;
  totalMinutos: number;
  motivos: Record<string, Motivo>;
}

export const FACTOR_RODEO = 1.3;
export const VELOCIDAD_KMH = 60;
export const MOJADO_MM_DEFAULT = 20;
export const URGENTE_DIAS_DEFAULT = 7;
export const LLUVIA_PROXIMA_MM_DEFAULT = 10;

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

/** Enlace estimado: línea recta con margen por los caminos y velocidad media rural. */
export const enlaceEstimado: EnlaceFn = (a, b) => {
  const km = rutaKm(a, b);
  return { km, minutos: minutosPara(km), fuente: 'estimado' };
};

const r1 = (n: number) => Math.round(n * 10) / 10;

type Costo = (a: ConId, b: ConId) => number;

function largo(path: ConId[], costo: Costo): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += costo(path[i - 1]!, path[i]!);
  return s;
}

/** Vecino más cercano desde `desde` (punto fijo, no entra en el resultado) + mejora 2-opt. */
function ordenarDesde(desde: ConId, pts: Parada[], costo: Costo): Parada[] {
  const rest = [...pts];
  const path: Parada[] = [];
  let cur: ConId = desde;
  while (rest.length) {
    let best = 0;
    let bestD = Number.POSITIVE_INFINITY;
    rest.forEach((p, i) => {
      const d = costo(cur, p);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    const [next] = rest.splice(best, 1);
    path.push(next!);
    cur = next!;
  }
  return dosOpt(desde, path, costo);
}

function dosOpt(desde: ConId, path: Parada[], costo: Costo): Parada[] {
  const n = path.length;
  if (n < 3) return path;
  let best = [...path];
  let bestLen = largo([desde, ...best], costo);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const cand = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const len = largo([desde, ...cand], costo);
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
function ordenarLibre(pts: Parada[], costo: Costo): Parada[] {
  if (pts.length <= 1) return pts;
  let best: Parada[] = pts;
  let bestLen = Number.POSITIVE_INFINITY;
  for (const first of pts) {
    const resto = pts.filter((p) => p !== first);
    const cand = [first, ...ordenarDesde(first, resto, costo)];
    const len = largo(cand, costo);
    if (len < bestLen) {
      bestLen = len;
      best = cand;
    }
  }
  return best;
}

/**
 * Orden sugerido de visita. Grupos, en este orden:
 * 1. Accesos que vencen pronto (si no, se pierde la oportunidad).
 * 2. Secos con lluvia prevista en los próximos 3 días: conviene ir antes de que llueva.
 * 3. Secos sin lluvia prevista.
 * 4. Mojados (lluvia reciente ≥ `mojadoMm`): el suelo está húmedo y conviene dar tiempo.
 * Dentro de cada grupo se minimiza el recorrido (vecino más cercano + 2-opt) según `opts.enlace`
 * (rutas reales) o, sin eso, en línea recta.
 */
export function planificarRecorrido(paradas: Parada[], opts: PlanOpts = {}): Plan {
  const mojadoMm = opts.mojadoMm ?? MOJADO_MM_DEFAULT;
  const urgenteDias = opts.urgenteDias ?? URGENTE_DIAS_DEFAULT;
  const lluviaProxima = opts.lluviaProximaMm ?? LLUVIA_PROXIMA_MM_DEFAULT;
  const enlace = opts.enlace ?? enlaceEstimado;
  const costo: Costo = (a, b) => enlace(a, b).km;

  const urgentes: Parada[] = [];
  const antes: Parada[] = [];
  const secos: Parada[] = [];
  const mojados: Parada[] = [];
  const motivos: Record<string, Motivo> = {};
  for (const p of paradas) {
    if (p.venceEnDias != null && p.venceEnDias <= urgenteDias) {
      urgentes.push(p);
      motivos[p.id] = 'vence';
    } else if ((p.mm ?? 0) >= mojadoMm) {
      mojados.push(p);
      motivos[p.id] = 'mojado';
    } else if ((p.pronosticoMm ?? 0) >= lluviaProxima) {
      antes.push(p);
      motivos[p.id] = 'antes_de_llover';
    } else {
      secos.push(p);
      motivos[p.id] = null;
    }
  }

  const inicio: ConId | null = opts.inicio ? { ...opts.inicio, id: INICIO_ID } : null;
  const orden: Parada[] = [];
  let pos: ConId | null = inicio;
  for (const grupo of [urgentes, antes, secos, mojados]) {
    if (!grupo.length) continue;
    const sub = pos ? ordenarDesde(pos, grupo, costo) : ordenarLibre(grupo, costo);
    orden.push(...sub);
    pos = sub[sub.length - 1] ?? pos;
  }
  return { ...medirOrden(orden, opts.inicio ?? null, enlace), motivos };
}

/** Calcula tramos y totales de un orden dado (también sirve después de reordenar a mano). */
export function medirOrden(
  orden: Parada[],
  inicio: Punto | null = null,
  enlace: EnlaceFn = enlaceEstimado,
): Omit<Plan, 'motivos'> {
  const tramos: Tramo[] = [];
  let prev: ConId | null = inicio ? { ...inicio, id: INICIO_ID } : null;
  let totalKm = 0;
  let totalMin = 0;
  for (const p of orden) {
    const e: Enlace = prev ? enlace(prev, p) : { km: 0, minutos: 0, fuente: 'estimado' };
    tramos.push({ id: p.id, km: r1(e.km), minutos: Math.round(e.minutos), fuente: e.fuente });
    totalKm += e.km;
    totalMin += e.minutos;
    prev = p;
  }
  return {
    orden: orden.map((p) => p.id),
    tramos,
    totalKm: r1(totalKm),
    totalMinutos: Math.round(totalMin),
  };
}

/** Arma el cálculo de enlaces con los pares que mandó el servidor; los que falten se estiman. */
export function enlaceDesdePares(pares: RecorridoParDto[]): EnlaceFn {
  const m = new Map(pares.map((p) => [`${p.desde}>${p.hasta}`, p]));
  return (a, b) => {
    const p = m.get(`${a.id}>${b.id}`);
    return p ? { km: p.km, minutos: p.minutos, fuente: p.fuente } : enlaceEstimado(a, b);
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
