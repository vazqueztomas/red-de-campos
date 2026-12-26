import { createHash } from 'node:crypto';
import {
  NDVI_FUENTE,
  type NdviCeldas,
  type NdviMapaOut,
  type NdviOut,
  type NdviPunto,
} from '@campos/shared/ndvi';
import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { loteNdvi, loteNdviEstado } from '../../db/schema';
import type { GeoPolygon } from '../../db/types/geography';
import { AppError } from '../../http/errors';
import { addDays, hoyAr } from '../clima/series';
import type { Jobs } from '../jobs';
import { getLoteRow, type LoteRow } from '../lotes/queries';
import { type Grilla, mapaNdviDeLote, ndviDeLote, offsetDe, type Punto } from './calc';
import { lectorCog, type RasterReader } from './cog';
import { type Escena, earthSearch, type StacClient } from './stac';
import { lngLatAUtm, utmALngLat, zonaDeEpsg } from './utm';

export const NDVI_SYNC = 'ndvi_sync';
/** Cuánto atrás se mira. */
export const NDVI_VENTANA_DIAS = 150;
/** Sentinel-2 pasa cada ~5 días: no vale buscar de nuevo antes de esto. */
const REFRESCO_MS = 2 * 24 * 3_600_000;
/** Escenas procesadas por corrida (la cola sigue en otra corrida). */
const ESCENAS_POR_CORRIDA = 10;
const CONCURRENCIA = 3;

export interface NdviDeps {
  stac: StacClient;
  raster: RasterReader;
}

export function defaultNdviDeps(): NdviDeps {
  return { stac: earthSearch(), raster: lectorCog };
}

function anilloDe(geom: GeoPolygon): Punto[] {
  return (geom.coordinates[0] ?? []).map(([lng, lat]) => [lng!, lat!] as Punto);
}

export function hashGeom(geom: GeoPolygon): string {
  return createHash('sha1').update(JSON.stringify(geom.coordinates)).digest('hex');
}

function centro(anillo: Punto[]): { lat: number; lng: number } {
  const lngs = anillo.map((p) => p[0]);
  const lats = anillo.map((p) => p[1]);
  return {
    lng: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    lat: (Math.min(...lats) + Math.max(...lats)) / 2,
  };
}

interface Bandas {
  zona: NonNullable<ReturnType<typeof zonaDeEpsg>>;
  utm: Punto[];
  red: Grilla;
  nir: Grilla;
  scl: Grilla;
}

/** Lee las tres bandas recortadas al lote. `null` si la imagen no lo cubre o no es UTM. */
async function leerBandas(
  anillo: Punto[],
  escena: Escena,
  raster: RasterReader,
): Promise<Bandas | 'vacio' | null> {
  const zona = zonaDeEpsg(escena.epsg);
  if (!zona) return null;
  const utm = anillo.map(([lng, lat]) => lngLatAUtm(lng, lat, zona));
  const xs = utm.map((p) => p[0]);
  const ys = utm.map((p) => p[1]);
  const caja = {
    minX: Math.min(...xs) - 20,
    maxX: Math.max(...xs) + 20,
    minY: Math.min(...ys) - 20,
    maxY: Math.max(...ys) + 20,
  };
  const [red, nir, scl]: (Grilla | null)[] = await Promise.all([
    raster.leer(escena.red, caja),
    raster.leer(escena.nir, caja),
    raster.leer(escena.scl, caja),
  ]);
  if (!red || !nir || !scl) return 'vacio';
  return { zona, utm, red, nir, scl };
}

/** Calcula el NDVI de un lote para una escena; null si la imagen no lo cubre o falla la lectura. */
export async function medirEscena(
  anillo: Punto[],
  escena: Escena,
  raster: RasterReader,
): Promise<{ ndvi: number | null; validoPct: number } | null> {
  const b = await leerBandas(anillo, escena, raster);
  if (!b) return null;
  if (b === 'vacio') return { ndvi: null, validoPct: 0 };
  const r = ndviDeLote(b.red, b.nir, b.scl, b.utm, offsetDe(escena.fecha));
  return { ndvi: r.ndvi, validoPct: r.validoPct };
}

/** Procesa a lo sumo `n` tareas a la vez. */
async function enLotes<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += n) {
    out.push(...(await Promise.all(items.slice(i, i + n).map(fn))));
  }
  return out;
}

/**
 * Busca imágenes Sentinel-2 nuevas sobre el lote y guarda su NDVI. Devuelve cuántas quedan sin
 * procesar para que el llamador pida otra corrida.
 */
export async function sincronizarNdvi(
  db: DbOrTx,
  loteId: string,
  now: Date,
  deps: NdviDeps = defaultNdviDeps(),
): Promise<{ nuevas: number; pendientes: number }> {
  const lote = await getLoteRow(db, loteId);
  if (!lote?.geom) return { nuevas: 0, pendientes: 0 };
  const hash = hashGeom(lote.geom);
  const [estado] = await db.select().from(loteNdviEstado).where(eq(loteNdviEstado.loteId, loteId));
  if (estado && estado.geomHash !== hash) {
    await db.delete(loteNdvi).where(eq(loteNdvi.loteId, loteId));
  }
  const hoy = hoyAr(now);
  const anillo = anilloDe(lote.geom);
  const escenas = await deps.stac.buscar(centro(anillo), addDays(hoy, -NDVI_VENTANA_DIAS), hoy);

  const existentes = new Set(
    (
      await db.select({ fecha: loteNdvi.fecha }).from(loteNdvi).where(eq(loteNdvi.loteId, loteId))
    ).map((r) => r.fecha),
  );
  // Una por día: la de menos nubes (el mismo día puede haber dos pasadas que se solapan).
  const porDia = new Map<string, Escena>();
  for (const e of escenas) {
    if (existentes.has(e.fecha)) continue;
    const actual = porDia.get(e.fecha);
    if (!actual || (e.nubesPct ?? 100) < (actual.nubesPct ?? 100)) porDia.set(e.fecha, e);
  }
  const candidatas = [...porDia.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const tanda = candidatas.slice(0, ESCENAS_POR_CORRIDA);

  const medidas = await enLotes(tanda, CONCURRENCIA, async (e) => {
    try {
      const m = await medirEscena(anillo, e, deps.raster);
      return m ? { e, m } : null;
    } catch {
      return null; // una imagen que no se pudo leer se reintenta en la próxima corrida
    }
  });
  const filas = medidas.flatMap((x) =>
    x
      ? [{ loteId, fecha: x.e.fecha, ndvi: x.m.ndvi, validoPct: x.m.validoPct, escena: x.e.id }]
      : [],
  );
  if (filas.length > 0) await db.insert(loteNdvi).values(filas).onConflictDoNothing();
  // Si alguna lectura falló, no se marca como sincronizado: el próximo pedido reintenta.
  const completo = filas.length === tanda.length;
  if (completo) {
    await db
      .insert(loteNdviEstado)
      .values({ loteId, syncedAt: now, geomHash: hash })
      .onConflictDoUpdate({
        target: loteNdviEstado.loteId,
        set: { syncedAt: now, geomHash: hash },
      });
  }
  return { nuevas: filas.length, pendientes: candidatas.length - tanda.length };
}

/** Encola la búsqueda si nunca se hizo, el contorno cambió o pasaron 2 días. */
export async function requestNdviSync(
  db: DbOrTx,
  jobs: Jobs,
  lote: LoteRow,
  now: Date,
): Promise<boolean> {
  if (!lote.geom) return false;
  const [estado] = await db.select().from(loteNdviEstado).where(eq(loteNdviEstado.loteId, lote.id));
  const fresco =
    estado &&
    estado.geomHash === hashGeom(lote.geom) &&
    now.getTime() - estado.syncedAt.getTime() < REFRESCO_MS;
  if (fresco) return false;
  await jobs.enqueue(
    NDVI_SYNC,
    { loteId: lote.id },
    {
      singletonKey: `ndvi:${lote.id}:${hoyAr(now)}:${Math.floor(now.getHours() / 6)}`,
      retryLimit: 3,
      retryBackoff: true,
    },
  );
  return true;
}

export async function leerNdvi(
  db: DbOrTx,
  lote: LoteRow,
  opts: { actualizando: boolean; apagado: boolean },
): Promise<NdviOut> {
  const base = { fuente: NDVI_FUENTE, actualizando: opts.actualizando };
  if (!lote.geom) return { ...base, estado: 'sin_poligono', serie: [], sincronizadoEn: null };
  const [estado] = await db.select().from(loteNdviEstado).where(eq(loteNdviEstado.loteId, lote.id));
  const filas =
    estado && estado.geomHash === hashGeom(lote.geom)
      ? await db
          .select()
          .from(loteNdvi)
          .where(eq(loteNdvi.loteId, lote.id))
          .orderBy(asc(loteNdvi.fecha))
      : [];
  const serie: NdviPunto[] = filas.flatMap((f) =>
    f.ndvi === null ? [] : [{ fecha: f.fecha, ndvi: f.ndvi, validoPct: f.validoPct }],
  );
  const sincronizadoEn = estado?.syncedAt.toISOString() ?? null;
  if (serie.length > 0) return { ...base, estado: 'ok', serie, sincronizadoEn };
  if (opts.apagado && !estado) return { ...base, estado: 'apagado', serie, sincronizadoEn };
  return { ...base, estado: 'sin_datos', serie, sincronizadoEn };
}

/** Último NDVI de varios lotes (para resúmenes del campo). */
export async function ultimoNdviPorLote(
  db: DbOrTx,
  loteIds: string[],
): Promise<Map<string, NdviPunto>> {
  const mapa = new Map<string, NdviPunto>();
  if (loteIds.length === 0) return mapa;
  const filas = await db
    .select()
    .from(loteNdvi)
    .where(inArray(loteNdvi.loteId, loteIds))
    .orderBy(asc(loteNdvi.fecha));
  for (const f of filas) {
    if (f.ndvi !== null)
      mapa.set(f.loteId, { fecha: f.fecha, ndvi: f.ndvi, validoPct: f.validoPct });
  }
  return mapa;
}

type MapaCalculado = Pick<NdviMapaOut, 'ndvi' | 'validoPct' | 'ladoM' | 'distribucion' | 'celdas'>;

/** Releer una imagen cuesta (bandas por HTTP): se recuerdan las últimas mapas calculados. */
const CACHE_MAX = 40;
const cacheMapas = new Map<string, MapaCalculado>();

/** Mapa de celdas del NDVI de una escena sobre el contorno del lote (coordenadas lng/lat). */
export async function calcularMapa(
  anillo: Punto[],
  escena: Escena,
  raster: RasterReader,
): Promise<MapaCalculado | null> {
  const b = await leerBandas(anillo, escena, raster);
  if (!b || b === 'vacio') return null;
  const m = mapaNdviDeLote(b.red, b.nir, b.scl, b.utm, offsetDe(escena.fecha));
  const redondeo = (n: number) => Math.round(n * 1e6) / 1e6;
  const features: NdviCeldas['features'] = m.celdas.map((c) => {
    const esquinas: [number, number][] = [
      [c.x0, c.y0],
      [c.x0 + m.lado, c.y0],
      [c.x0 + m.lado, c.y0 - m.lado],
      [c.x0, c.y0 - m.lado],
      [c.x0, c.y0],
    ];
    return {
      type: 'Feature',
      properties: { ndvi: c.ndvi },
      geometry: {
        type: 'Polygon',
        coordinates: [
          esquinas.map(([x, y]) => {
            const [lng, lat] = utmALngLat(x, y, b.zona);
            return [redondeo(lng), redondeo(lat)];
          }),
        ],
      },
    };
  });
  return {
    ndvi: m.ndvi,
    validoPct: m.validoPct,
    ladoM: m.lado,
    distribucion: m.distribucion,
    celdas: { type: 'FeatureCollection', features },
  };
}

/**
 * NDVI dentro del lote para una imagen (la más nueva con valor, o la `fecha` pedida): celdas de
 * 10 m para ver manchones. No se guarda en la base: se vuelve a leer la imagen y se recuerda un rato.
 */
export async function mapaNdvi(
  db: DbOrTx,
  lote: LoteRow,
  opts: { fecha?: string; apagado: boolean },
  deps: NdviDeps = defaultNdviDeps(),
): Promise<NdviMapaOut> {
  const vacio = (estado: NdviMapaOut['estado'], fechas: string[] = []): NdviMapaOut => ({
    estado,
    fecha: null,
    fechas,
    ndvi: null,
    validoPct: 0,
    ladoM: 10,
    distribucion: { suelo: 0, bajo: 0, medio: 0, alto: 0 },
    celdas: { type: 'FeatureCollection', features: [] },
    fuente: NDVI_FUENTE,
  });
  if (!lote.geom) return vacio('sin_poligono');
  const hash = hashGeom(lote.geom);
  const [estado] = await db.select().from(loteNdviEstado).where(eq(loteNdviEstado.loteId, lote.id));
  if (!estado || estado.geomHash !== hash) return vacio(opts.apagado ? 'apagado' : 'sin_datos');
  const filas = await db
    .select()
    .from(loteNdvi)
    .where(and(eq(loteNdvi.loteId, lote.id), isNotNull(loteNdvi.ndvi)))
    .orderBy(desc(loteNdvi.fecha));
  const fechas = filas.map((f) => f.fecha);
  if (filas.length === 0) return vacio('sin_datos');
  const fila = opts.fecha ? filas.find((f) => f.fecha === opts.fecha) : filas[0];
  if (!fila) throw new AppError('not_found', 404, 'No hay imagen de ese día');

  const clave = `${lote.id}:${hash}:${fila.escena}`;
  let m = cacheMapas.get(clave) ?? null;
  if (!m) {
    const escena = await deps.stac.porId(fila.escena);
    if (!escena) throw new AppError('ndvi_imagen_no_disponible', 502, 'No se pudo leer la imagen');
    try {
      m = await calcularMapa(anilloDe(lote.geom), escena, deps.raster);
    } catch {
      throw new AppError('ndvi_imagen_no_disponible', 502, 'No se pudo leer la imagen');
    }
    if (!m) throw new AppError('ndvi_imagen_no_disponible', 502, 'No se pudo leer la imagen');
    if (cacheMapas.size >= CACHE_MAX) cacheMapas.delete(cacheMapas.keys().next().value!);
    cacheMapas.set(clave, m);
  }
  return { estado: 'ok', fecha: fila.fecha, fechas, fuente: NDVI_FUENTE, ...m };
}
