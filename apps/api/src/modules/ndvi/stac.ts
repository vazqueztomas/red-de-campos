import { NDVI_FUENTE } from '@campos/shared/ndvi';

const API = 'https://earth-search.aws.element84.com/v1/search';
/** Escenas con más nubes que esto no se miran. */
const NUBES_MAX = 80;

export interface Escena {
  id: string;
  /** Día UTC de la toma (YYYY-MM-DD). */
  fecha: string;
  nubesPct: number | null;
  epsg: number;
  red: string;
  nir: string;
  scl: string;
}

export interface StacClient {
  buscar(punto: { lat: number; lng: number }, desde: string, hasta: string): Promise<Escena[]>;
  /** Una escena por su id (para volver a leer una imagen ya medida). */
  porId(id: string): Promise<Escena | null>;
}

interface Feature {
  id: string;
  properties: Record<string, unknown>;
  assets: Record<string, { href?: string } | undefined>;
}

/** Acepta `proj:epsg: 32720` (STAC 1.0) y `proj:code: "EPSG:32720"` (proj 2.0). */
export function epsgDe(props: Record<string, unknown>): number | null {
  const e = props['proj:epsg'];
  if (typeof e === 'number') return e;
  const c = props['proj:code'];
  if (typeof c === 'string') {
    const n = Number.parseInt(c.replace(/^EPSG:/i, ''), 10);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function escenaDe(f: Feature): Escena | null {
  const dt = f.properties.datetime;
  const epsg = epsgDe(f.properties);
  const red = f.assets.red?.href;
  const nir = f.assets.nir?.href;
  const scl = f.assets.scl?.href;
  if (typeof dt !== 'string' || !epsg || !red || !nir || !scl) return null;
  const nubes = f.properties['eo:cloud_cover'];
  return {
    id: f.id,
    fecha: dt.slice(0, 10),
    nubesPct: typeof nubes === 'number' ? nubes : null,
    epsg,
    red,
    nir,
    scl,
  };
}

/** Catálogo STAC público de Earth Search (Element 84): Sentinel-2 L2A en COG, sin clave. */
export function earthSearch(doFetch: typeof fetch = fetch): StacClient {
  return {
    async buscar({ lat, lng }, desde, hasta) {
      const res = await doFetch(API, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Tranquera (tranquera-app.vercel.app)',
        },
        body: JSON.stringify({
          collections: ['sentinel-2-l2a'],
          intersects: { type: 'Point', coordinates: [lng, lat] },
          datetime: `${desde}T00:00:00Z/${hasta}T23:59:59Z`,
          query: { 'eo:cloud_cover': { lt: NUBES_MAX } },
          sortby: [{ field: 'properties.datetime', direction: 'desc' }],
          limit: 60,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`Earth Search respondió ${res.status}`);
      const json = (await res.json()) as { features?: Feature[] };
      return (json.features ?? []).flatMap((f) => escenaDe(f) ?? []);
    },
    async porId(id) {
      const res = await doFetch(API, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'Tranquera (tranquera-app.vercel.app)',
        },
        body: JSON.stringify({ collections: ['sentinel-2-l2a'], ids: [id], limit: 1 }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`Earth Search respondió ${res.status}`);
      const json = (await res.json()) as { features?: Feature[] };
      const f = json.features?.[0];
      return f ? escenaDe(f) : null;
    },
  };
}

export { NDVI_FUENTE };
