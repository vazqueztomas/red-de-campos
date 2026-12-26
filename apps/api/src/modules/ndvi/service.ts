import { createHash } from 'node:crypto';
import { NDVI_FUENTE, type NdviOut, type NdviPunto } from '@campos/shared/ndvi';
import { asc, eq, inArray } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { loteNdvi, loteNdviEstado } from '../../db/schema';
import type { GeoPolygon } from '../../db/types/geography';
import { addDays, hoyAr } from '../clima/series';
import type { Jobs } from '../jobs';
import { getLoteRow, type LoteRow } from '../lotes/queries';
import { type Grilla, ndviDeLote, offsetDe, type Punto } from './calc';
import { lectorCog, type RasterReader } from './cog';
import { type Escena, earthSearch, type StacClient } from './stac';
import { lngLatAUtm, zonaDeEpsg } from './utm';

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

/** Calcula el NDVI de un lote para una escena; null si la imagen no lo cubre o falla la lectura. */
export async function medirEscena(
  anillo: Punto[],
  escena: Escena,
  raster: RasterReader,
): Promise<{ ndvi: number | null; validoPct: number } | null> {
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
  if (!red || !nir || !scl) return { ndvi: null, validoPct: 0 };
  const r = ndviDeLote(red, nir, scl, utm, offsetDe(escena.fecha));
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
