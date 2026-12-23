import type { ClimaFuente } from '@campos/shared/clima';

export const INTA_FUENTE: ClimaFuente = {
  nombre: 'INTA SIGA (red de estaciones)',
  url: 'https://siga.inta.gob.ar/',
  // Los términos de uso de SIGA no están publicados: confirmarlos con INTA antes de monetizar.
  licencia: 'datos públicos de INTA',
  resolucion: 'estaciones puntuales',
};

export const INTA_ID = 'inta_siga';
const ENDPOINT = 'https://siga.inta.gob.ar/u2ce3SGNgPEC3pfY.php';

export interface EstacionIntaDto {
  externoId: string;
  nombre: string;
  provincia: string | null;
  lat: number;
  lng: number;
}
export interface DatoIntaDto {
  externoId: string;
  fecha: string;
  mm: number;
}

interface RawEstacion {
  id?: unknown;
  nombre?: unknown;
  provincia?: unknown;
  latitud?: unknown;
  longitud?: unknown;
  visible?: unknown;
}
interface RawDato {
  idEstacion?: unknown;
  fecha?: unknown;
  precipitacion?: unknown;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Argentina continental e islas: descarta estaciones con coordenadas imposibles. */
const dentroDeArgentina = (lat: number, lng: number) =>
  lat <= -21 && lat >= -56 && lng >= -74 && lng <= -53;

export function parseEstaciones(raw: unknown): EstacionIntaDto[] {
  if (!Array.isArray(raw)) throw new Error('INTA SIGA: la lista de estaciones no es un arreglo');
  const out: EstacionIntaDto[] = [];
  for (const e of raw as RawEstacion[]) {
    const id = num(e.id);
    const lat = num(e.latitud);
    const lng = num(e.longitud);
    if (id == null || lat == null || lng == null || e.visible === false) continue;
    if (!dentroDeArgentina(lat, lng)) continue;
    out.push({
      externoId: String(id),
      nombre: typeof e.nombre === 'string' ? e.nombre.trim() : `Estación ${id}`,
      provincia: typeof e.provincia === 'string' ? e.provincia : null,
      lat,
      lng,
    });
  }
  return out;
}

export function parseDatosDiarios(raw: unknown): DatoIntaDto[] {
  if (!Array.isArray(raw)) throw new Error('INTA SIGA: los datos diarios no son un arreglo');
  const out: DatoIntaDto[] = [];
  for (const d of raw as RawDato[]) {
    const id = num(d.idEstacion);
    const mm = num(d.precipitacion);
    if (id == null || mm == null || typeof d.fecha !== 'string') continue;
    // Se descarta lo imposible (negativos, más de 400 mm en un día); el resto lo filtra `estimar`.
    if (mm < 0 || mm > 400) continue;
    out.push({ externoId: String(id), fecha: d.fecha.slice(0, 10), mm });
  }
  return out;
}

async function getJson(doFetch: typeof fetch, tipo: 'estacion' | 'datodiario'): Promise<unknown> {
  const url = `${ENDPOINT}?param_type=${tipo}&param_value=`;
  const res = await doFetch(url, { signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`INTA SIGA respondió ${res.status}`);
  return res.json();
}

/** Estaciones y datos diarios del último mes (todas las estaciones, un solo pedido cada uno). */
export async function fetchInta(doFetch: typeof fetch = fetch) {
  const [est, dat] = await Promise.all([
    getJson(doFetch, 'estacion'),
    getJson(doFetch, 'datodiario'),
  ]);
  return { estaciones: parseEstaciones(est), datos: parseDatosDiarios(dat) };
}
