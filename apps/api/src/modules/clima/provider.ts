import type { ClimaFuente } from '@campos/shared/clima';

/** Un día de clima de una celda. `null` = el proveedor no tiene el dato (todavía). */
export interface DiaClima {
  fecha: string;
  lluviaMm: number | null;
  tmax: number | null;
  tmin: number | null;
  humedadSuperficial: number | null;
  humedadRaices: number | null;
}

export interface Celda {
  lat: number;
  lng: number;
}

/** Proveedor de clima diario por celda de grilla. */
export interface ClimaProvider {
  /** `nasa_power`: se guarda en `clima_celdas.fuente`. */
  readonly id: string;
  readonly fuente: ClimaFuente;
  /** Centro de la celda de la grilla del proveedor que contiene el punto. */
  celdaDe(point: Celda): Celda;
  /** Datos diarios de `desde` a `hasta` (inclusive, `YYYY-MM-DD`) para el centro de la celda. */
  fetchDaily(celda: Celda, desde: string, hasta: string): Promise<DiaClima[]>;
}

export const NASA_POWER_FUENTE: ClimaFuente = {
  nombre: 'NASA POWER',
  url: 'https://power.larc.nasa.gov/',
  licencia: 'CC BY 4.0',
  resolucion: '0,5° × 0,625° (unos 50 km)',
};

/** Grilla nativa de MERRA-2 / GEOS-IT, la de los datos meteorológicos de POWER. */
const LAT_STEP = 0.5;
const LNG_STEP = 0.625;
const PARAMS = ['PRECTOTCORR', 'T2M_MAX', 'T2M_MIN', 'GWETTOP', 'GWETROOT'] as const;
/** POWER no publica un límite fijo, pero responde 429 a pedidos seguidos: se espacian. */
const MIN_INTERVAL_MS = 2_000;
const TIMEOUT_MS = 25_000;

const round = (v: number, step: number) => Math.round(Math.round(v / step) * step * 1e4) / 1e4;

interface PowerResponse {
  properties?: { parameter?: Partial<Record<(typeof PARAMS)[number], Record<string, number>>> };
  header?: { fill_value?: number };
}

export interface NasaPowerOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  minIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** NASA POWER, API diaria por punto (sin clave). https://power.larc.nasa.gov/docs/services/api/ */
export function createNasaPowerProvider(opts: NasaPowerOptions = {}): ClimaProvider {
  const doFetch = opts.fetch ?? fetch;
  const baseUrl = opts.baseUrl ?? 'https://power.larc.nasa.gov/api/temporal/daily/point';
  const minInterval = opts.minIntervalMs ?? MIN_INTERVAL_MS;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let last = 0;

  return {
    id: 'nasa_power',
    fuente: NASA_POWER_FUENTE,
    celdaDe: (p) => ({ lat: round(p.lat, LAT_STEP), lng: round(p.lng, LNG_STEP) }),
    async fetchDaily(celda, desde, hasta) {
      const wait = last + minInterval - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const url = new URL(baseUrl);
      url.search = new URLSearchParams({
        parameters: PARAMS.join(','),
        community: 'AG',
        latitude: String(celda.lat),
        longitude: String(celda.lng),
        start: desde.replaceAll('-', ''),
        end: hasta.replaceAll('-', ''),
        format: 'JSON',
      }).toString();
      const res = await doFetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`NASA POWER respondió ${res.status}`);
      return parsePower((await res.json()) as PowerResponse);
    },
  };
}

/** Convierte la respuesta de POWER (un objeto por parámetro, clave `YYYYMMDD`) en días. */
export function parsePower(body: PowerResponse): DiaClima[] {
  const p = body.properties?.parameter;
  if (!p) throw new Error('Respuesta de NASA POWER sin `properties.parameter`');
  const fill = body.header?.fill_value ?? -999;
  const val = (param: (typeof PARAMS)[number], key: string) => {
    const v = p[param]?.[key];
    return typeof v === 'number' && v !== fill && v > -900 ? v : null;
  };
  const keys = Object.keys(p.PRECTOTCORR ?? p.T2M_MAX ?? {}).sort();
  return keys.map((k) => ({
    fecha: `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`,
    lluviaMm: val('PRECTOTCORR', k),
    tmax: val('T2M_MAX', k),
    tmin: val('T2M_MIN', k),
    humedadSuperficial: val('GWETTOP', k),
    humedadRaices: val('GWETROOT', k),
  }));
}
