import type { PronosticoFuenteDto } from '@campos/shared/recorrido';
import type { HoraPronostico } from '../pulverizar/semaforo';

export interface Pt {
  lat: number;
  lng: number;
}

/** Costo de ir de un punto a otro por camino; null = el servicio no pudo calcular ese par. */
export type Costo = { km: number; minutos: number } | null;

/** Servicio de rutas: matriz de costos entre todos los pares de puntos (ruteo por calles y caminos). */
export interface RoutingProvider {
  readonly id: string;
  readonly nombre: string;
  /** `matrix[i][j]` = de `puntos[i]` a `puntos[j]`. Tira si el servicio falla o no hay créditos. */
  matrix(puntos: Pt[]): Promise<Costo[][]>;
}

export interface FuenteForecast extends PronosticoFuenteDto {}

/** Lluvia prevista por tramos de 6 h (hora UTC de inicio del tramo). */
export interface TramoLluvia {
  t: string;
  mm: number;
}

export interface ForecastProvider {
  readonly id: string;
  readonly fuente: FuenteForecast;
  /** Centro de la celda que contiene al punto: al proveedor nunca se le pasa la ubicación exacta. */
  celdaDe(p: Pt): Pt;
  fetch(celda: Pt): Promise<TramoLluvia[]>;
  /** Pronóstico hora por hora (viento, humedad, temperatura, lluvia) para el semáforo de pulverizar. */
  fetchHoras?(celda: Pt): Promise<HoraPronostico[]>;
}

export interface RecorridoProviders {
  /** null = sin ruteo real: todas las distancias son estimadas. */
  routing: RoutingProvider | null;
  /** null = sin pronóstico. */
  forecast: ForecastProvider | null;
}

const TIMEOUT_MS = 20_000;

// ---------------------------------------------------------------------------------------------
// ArcGIS Location Platform: matriz origen-destino (solveODCostMatrix).
// Precio (location.arcgis.com/pricing): USD 0,05 por 1.000 pares; un recorrido de 12 campos son
// 13 × 13 = 169 pares (unos USD 0,008), y el caché por par evita repetirlos.
// ---------------------------------------------------------------------------------------------

export const ARCGIS_OD_URL =
  'https://route-api.arcgis.com/arcgis/rest/services/World/OriginDestinationCostMatrix/NAServer/OriginDestinationCostMatrix_World/solveODCostMatrix';

export interface ArcgisRoutingOptions {
  apiKey: string;
  fetch?: typeof fetch;
  url?: string;
}

function featureSet(puntos: Pt[]) {
  return {
    features: puntos.map((p, i) => ({
      geometry: { x: p.lng, y: p.lat, spatialReference: { wkid: 4326 } },
      attributes: { Name: String(i + 1) },
    })),
  };
}

interface OdResponse {
  error?: { code?: number; message?: string };
  odCostMatrix?: { costAttributeNames?: string[] } & Record<string, unknown>;
}

/** Interpreta `odCostMatrix`: `{ costAttributeNames, "<origen>": { "<destino>": [costos…] } }`. */
export function parseOdCostMatrix(body: OdResponse, n: number): Costo[][] {
  if (body.error) {
    throw new Error(`ArcGIS ${body.error.code ?? ''}: ${body.error.message ?? 'error'}`);
  }
  const m = body.odCostMatrix;
  const names = m?.costAttributeNames;
  if (!m || !Array.isArray(names)) throw new Error('Respuesta de ArcGIS sin odCostMatrix');
  const iTime = names.findIndex((x) => /time/i.test(x));
  const iKm = names.findIndex((x) => /kilomet|distance/i.test(x));
  if (iTime < 0 || iKm < 0) throw new Error('odCostMatrix sin tiempo y distancia');
  const out: Costo[][] = Array.from({ length: n }, () => Array<Costo>(n).fill(null));
  for (let i = 0; i < n; i++) {
    const row = m[String(i + 1)] as Record<string, number[]> | undefined;
    if (!row) continue;
    for (let j = 0; j < n; j++) {
      const c = row[String(j + 1)];
      if (!Array.isArray(c)) continue;
      const minutos = Number(c[iTime]);
      const km = Number(c[iKm]);
      if (Number.isFinite(minutos) && Number.isFinite(km)) out[i]![j] = { km, minutos };
    }
  }
  return out;
}

export function createArcgisRouting(opts: ArcgisRoutingOptions): RoutingProvider {
  const doFetch = opts.fetch ?? fetch;
  const url = opts.url ?? ARCGIS_OD_URL;
  return {
    id: 'arcgis',
    nombre: 'ArcGIS (Esri)',
    async matrix(puntos) {
      const form = new URLSearchParams({
        f: 'json',
        token: opts.apiKey,
        origins: JSON.stringify(featureSet(puntos)),
        destinations: JSON.stringify(featureSet(puntos)),
        outputType: 'esriNAODOutputSparseMatrix',
        travelMode: 'driving',
        impedanceAttributeName: 'TravelTime',
      });
      const res = await doFetch(url, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`ArcGIS respondió ${res.status}`);
      return parseOdCostMatrix((await res.json()) as OdResponse, puntos.length);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// MET Norway Locationforecast 2.0: gratis, CC BY 4.0, uso comercial permitido con atribución y
// con un User-Agent que identifique la app. https://api.met.no/doc/TermsOfService
// ---------------------------------------------------------------------------------------------

export const METNO_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';

export const METNO_FUENTE: FuenteForecast = {
  nombre: 'MET Noruega (Locationforecast)',
  url: 'https://api.met.no/',
  licencia: 'CC BY 4.0',
};

const CELDA = 0.1;
const roundTo = (v: number, step: number) => Math.round(Math.round(v / step) * step * 1e4) / 1e4;

interface MetnoResponse {
  properties?: {
    timeseries?: Array<{
      time: string;
      data?: {
        instant?: {
          details?: {
            air_temperature?: number;
            relative_humidity?: number;
            wind_speed?: number;
          };
        };
        next_1_hours?: { details?: { precipitation_amount?: number } };
        next_6_hours?: { details?: { precipitation_amount?: number } };
      };
    }>;
  };
}

/** Horas sueltas (las que traen `next_1_hours`; después MET pasa a tramos de 6 h). Viento m/s → km/h. */
export function parseMetnoHoras(body: MetnoResponse): HoraPronostico[] {
  const out: HoraPronostico[] = [];
  for (const e of body.properties?.timeseries ?? []) {
    const d = e.data?.instant?.details;
    const mm = e.data?.next_1_hours?.details?.precipitation_amount;
    if (!d || typeof mm !== 'number') continue;
    if (
      typeof d.wind_speed !== 'number' ||
      typeof d.relative_humidity !== 'number' ||
      typeof d.air_temperature !== 'number'
    ) {
      continue;
    }
    out.push({
      t: e.time,
      vientoKmh: Math.round(d.wind_speed * 3.6 * 10) / 10,
      humedad: d.relative_humidity,
      temp: d.air_temperature,
      mm,
    });
  }
  return out;
}

/** Tramos de 6 h que empiezan a las 00, 06, 12 y 18 UTC (sin superponerse). */
export function parseMetno(body: MetnoResponse): TramoLluvia[] {
  const out: TramoLluvia[] = [];
  for (const e of body.properties?.timeseries ?? []) {
    const mm = e.data?.next_6_hours?.details?.precipitation_amount;
    if (typeof mm !== 'number') continue;
    if (new Date(e.time).getUTCHours() % 6 !== 0) continue;
    out.push({ t: e.time, mm });
  }
  return out;
}

export interface MetnoOptions {
  /** Identifica la app ante MET (obligatorio por sus términos): nombre + sitio. */
  userAgent: string;
  fetch?: typeof fetch;
  url?: string;
}

export function createMetnoForecast(opts: MetnoOptions): ForecastProvider {
  const doFetch = opts.fetch ?? fetch;
  const url = opts.url ?? METNO_URL;
  async function pedir(celda: Pt): Promise<MetnoResponse> {
    const res = await doFetch(`${url}?lat=${celda.lat}&lon=${celda.lng}`, {
      headers: { 'User-Agent': opts.userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`MET Norway respondió ${res.status}`);
    return (await res.json()) as MetnoResponse;
  }
  return {
    id: 'metno',
    fuente: METNO_FUENTE,
    celdaDe: (p) => ({ lat: roundTo(p.lat, CELDA), lng: roundTo(p.lng, CELDA) }),
    async fetch(celda) {
      return parseMetno(await pedir(celda));
    },
    async fetchHoras(celda) {
      return parseMetnoHoras(await pedir(celda));
    },
  };
}

/** Suma la lluvia de los tramos que empiezan dentro de [desde, desde + horas). null si no cubren el período. */
export function lluviaPrevista(tramos: TramoLluvia[], desde: Date, horas: number): number | null {
  const ini = desde.getTime();
  const fin = ini + horas * 3_600_000;
  // El tramo en curso (empezó hasta 6 h antes) también cuenta.
  const dentro = tramos.filter((x) => {
    const t = new Date(x.t).getTime();
    return t + 6 * 3_600_000 > ini && t < fin;
  });
  const ultimo = tramos.length
    ? new Date(tramos[tramos.length - 1]!.t).getTime() + 6 * 3_600_000
    : 0;
  if (dentro.length === 0 || ultimo < fin - 6 * 3_600_000) return null;
  return Math.round(dentro.reduce((a, x) => a + x.mm, 0) * 10) / 10;
}
