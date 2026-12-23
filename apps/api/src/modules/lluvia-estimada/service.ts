import type { LluviaEstimacion } from '@campos/shared/clima';
import { and, between, eq, gte, inArray, lte, max, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import {
  chirpsCeldas,
  chirpsDiario,
  estacionesLluvia,
  estacionesLluviaDiario,
} from '../../db/schema';
import { addDays, hoyAr } from '../clima/series';
import type { Jobs } from '../jobs';
import {
  CHIRPS_DEMORA_DIAS,
  CHIRPS_FUENTE,
  chirpsUrl,
  leerIndice,
  leerPunto,
  pixelDe,
} from './chirps';
import { distanciaKm, type EstacionSerie, estimarConEstaciones, MAX_KM_ESTACION } from './estimar';
import { fetchInta, INTA_FUENTE, INTA_ID } from './inta';

export const LLUVIA_SYNC = 'lluvia_estimada_sync';
const CHUNK = 500;
/** Días de CHIRPS que se traen por corrida (el servidor limita los pedidos seguidos). */
const CHIRPS_DIAS_POR_CORRIDA = 10;
const CHIRPS_VENTANA_DIAS = 40;
/** Margen (grados) alrededor del punto donde se buscan estaciones: ~1,1° ≈ 120 km. */
const MARGEN_LAT = 1.1;
const MARGEN_LNG = 1.4;

export type OrigenLluvia = 'estaciones' | 'satelite';

export interface DiaEstimado {
  mm: number;
  origen: OrigenLluvia;
  estaciones: number | null;
  distanciaMinKm: number | null;
  distanciaMaxKm: number | null;
}

export interface EstimacionRango {
  dias: Map<string, DiaEstimado>;
  /** Primer día para el que esta zona tiene datos de estaciones o CHIRPS (antes cae a NASA POWER). */
  cubreDesde: string | null;
}

/** Guarda estaciones y lluvia diaria de INTA SIGA (último mes de toda la red). */
export async function sincronizarEstaciones(
  db: DbOrTx,
  doFetch: typeof fetch = fetch,
): Promise<{ estaciones: number; dias: number }> {
  const { estaciones, datos } = await fetchInta(doFetch);
  const conDato = new Set(datos.map((d) => d.externoId));
  const aGuardar = estaciones.filter((e) => conDato.has(e.externoId));
  if (aGuardar.length === 0) return { estaciones: 0, dias: 0 };
  const rows = await db
    .insert(estacionesLluvia)
    .values(aGuardar.map((e) => ({ fuente: INTA_ID, ...e })))
    .onConflictDoUpdate({
      target: [estacionesLluvia.fuente, estacionesLluvia.externoId],
      set: {
        nombre: sql`excluded.nombre`,
        provincia: sql`excluded.provincia`,
        lat: sql`excluded.lat`,
        lng: sql`excluded.lng`,
      },
    })
    .returning({ id: estacionesLluvia.id, externoId: estacionesLluvia.externoId });
  const idDe = new Map(rows.map((r) => [r.externoId, r.id]));
  const dias = datos.flatMap((d) => {
    const estacionId = idDe.get(d.externoId);
    return estacionId ? [{ estacionId, fecha: d.fecha, mm: d.mm }] : [];
  });
  for (let i = 0; i < dias.length; i += CHUNK) {
    await db
      .insert(estacionesLluviaDiario)
      .values(dias.slice(i, i + CHUNK))
      .onConflictDoUpdate({
        target: [estacionesLluviaDiario.estacionId, estacionesLluviaDiario.fecha],
        set: { mm: sql`excluded.mm` },
      });
  }
  return { estaciones: rows.length, dias: dias.length };
}

/** Completa CHIRPS de las celdas registradas (días que faltan, hasta hoy − demora). */
export async function sincronizarChirps(
  db: DbOrTx,
  now: Date,
  doFetch: typeof fetch = fetch,
  espera: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<{ dias: number }> {
  const celdas = await db.select().from(chirpsCeldas);
  if (celdas.length === 0) return { dias: 0 };
  const hasta = addDays(hoyAr(now), -CHIRPS_DEMORA_DIAS);
  const desde = addDays(hasta, -(CHIRPS_VENTANA_DIAS - 1));
  const tienen = await db
    .select({ celdaId: chirpsDiario.celdaId, fecha: chirpsDiario.fecha })
    .from(chirpsDiario)
    .where(
      and(
        inArray(
          chirpsDiario.celdaId,
          celdas.map((c) => c.id),
        ),
        between(chirpsDiario.fecha, desde, hasta),
      ),
    );
  const hecho = new Set(tienen.map((t) => `${t.celdaId}|${t.fecha}`));
  // Más reciente primero: lo que falta de la última semana importa más que lo viejo.
  const faltan: string[] = [];
  for (let f = hasta; f >= desde; f = addDays(f, -1)) {
    if (celdas.some((c) => !hecho.has(`${c.id}|${f}`))) faltan.push(f);
  }
  let guardados = 0;
  for (const fecha of faltan.slice(0, CHIRPS_DIAS_POR_CORRIDA)) {
    const indice = await leerIndice(doFetch, chirpsUrl(fecha));
    if (!indice) continue; // todavía no publicado
    const nuevos: Array<{ celdaId: string; fecha: string; mm: number }> = [];
    for (const c of celdas) {
      if (hecho.has(`${c.id}|${fecha}`)) continue;
      const p = pixelDe(c.lat, c.lng);
      const mm = await leerPunto(doFetch, fecha, p.row, p.col, indice);
      if (mm != null) nuevos.push({ celdaId: c.id, fecha, mm });
    }
    if (nuevos.length) {
      await db
        .insert(chirpsDiario)
        .values(nuevos)
        .onConflictDoUpdate({
          target: [chirpsDiario.celdaId, chirpsDiario.fecha],
          set: { mm: sql`excluded.mm` },
        });
      guardados += nuevos.length;
    }
    await espera(1_000);
  }
  await db.update(chirpsCeldas).set({ syncedAt: now });
  return { dias: guardados };
}

/** Encola la sincronización si las estaciones o alguna celda de CHIRPS tienen más de 1 día de atraso. */
export async function requestLluviaSync(db: DbOrTx, jobs: Jobs, now: Date): Promise<void> {
  const hoy = hoyAr(now);
  const [r] = await db
    .select({ ultimo: max(estacionesLluviaDiario.fecha) })
    .from(estacionesLluviaDiario);
  // INTA publica el día anterior: con datos de anteayer o más nuevos no hace falta pedir.
  const estacionesAlDia = Boolean(r?.ultimo && r.ultimo >= addDays(hoy, -2));
  const [viejas] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(chirpsCeldas)
    .where(
      sql`${chirpsCeldas.syncedAt} is null or ${chirpsCeldas.syncedAt} < ${new Date(now.getTime() - 20 * 3_600_000)}`,
    );
  if (estacionesAlDia && !viejas?.n) return;
  await jobs.enqueue(
    LLUVIA_SYNC,
    {},
    { singletonKey: `lluvia:${hoy}`, retryLimit: 3, retryBackoff: true },
  );
}

/**
 * Lluvia estimada día por día para un punto (ubicación PÚBLICA del campo): estaciones de INTA
 * cercanas (≤ 100 km) por inversa de la distancia al cuadrado; si no hay ninguna, CHIRPS.
 */
export async function estimarLluvia(
  db: DbOrTx,
  punto: { lat: number; lng: number },
  desde: string,
  hasta: string,
): Promise<EstimacionRango> {
  const dias = new Map<string, DiaEstimado>();
  const cerca = await db
    .select({ id: estacionesLluvia.id, lat: estacionesLluvia.lat, lng: estacionesLluvia.lng })
    .from(estacionesLluvia)
    .where(
      and(
        between(estacionesLluvia.lat, punto.lat - MARGEN_LAT, punto.lat + MARGEN_LAT),
        between(estacionesLluvia.lng, punto.lng - MARGEN_LNG, punto.lng + MARGEN_LNG),
      ),
    );

  let cubreDesde: string | null = null;
  let hayEstacionCerca = false;
  if (cerca.length > 0) {
    const filas = await db
      .select()
      .from(estacionesLluviaDiario)
      .where(
        and(
          inArray(
            estacionesLluviaDiario.estacionId,
            cerca.map((c) => c.id),
          ),
          gte(estacionesLluviaDiario.fecha, addDays(desde, -29)),
          lte(estacionesLluviaDiario.fecha, hasta),
        ),
      );
    const series: EstacionSerie[] = cerca.map((c) => ({
      id: c.id,
      lat: c.lat,
      lng: c.lng,
      mm: new Map(),
    }));
    const porId = new Map(series.map((s) => [s.id, s]));
    for (const f of filas) {
      porId.get(f.estacionId)?.mm.set(f.fecha, f.mm);
      if (!cubreDesde || f.fecha < cubreDesde) cubreDesde = f.fecha;
    }
    hayEstacionCerca = series.some(
      (s) => s.mm.size > 0 && distanciaKm(punto.lat, punto.lng, s.lat, s.lng) <= MAX_KM_ESTACION,
    );
    for (let f = desde; f <= hasta; f = addDays(f, 1)) {
      const e = estimarConEstaciones(punto, f, series);
      if (e) {
        dias.set(f, {
          mm: e.mm,
          origen: 'estaciones',
          estaciones: e.estaciones,
          distanciaMinKm: e.distanciaMinKm,
          distanciaMaxKm: e.distanciaMaxKm,
        });
      }
    }
  }

  // Sin estaciones a ≤ 100 km: CHIRPS (se registra la celda para que el cron la complete). Si la
  // red todavía no se cargó (primera consulta), no se registra nada: no sabemos si hay estaciones.
  const redCargada =
    hayEstacionCerca ||
    (await db.select({ f: estacionesLluviaDiario.fecha }).from(estacionesLluviaDiario).limit(1))
      .length > 0;
  if (!hayEstacionCerca && redCargada) {
    const p = pixelDe(punto.lat, punto.lng);
    await db.insert(chirpsCeldas).values({ lat: p.lat, lng: p.lng }).onConflictDoNothing();
    const [celda] = await db
      .select({ id: chirpsCeldas.id })
      .from(chirpsCeldas)
      .where(and(eq(chirpsCeldas.lat, p.lat), eq(chirpsCeldas.lng, p.lng)));
    const filas = await db
      .select()
      .from(chirpsDiario)
      .where(
        and(
          eq(chirpsDiario.celdaId, celda.id),
          gte(chirpsDiario.fecha, desde),
          lte(chirpsDiario.fecha, hasta),
        ),
      );
    for (const f of filas) {
      if (!dias.has(f.fecha)) {
        dias.set(f.fecha, {
          mm: f.mm,
          origen: 'satelite',
          estaciones: null,
          distanciaMinKm: null,
          distanciaMaxKm: null,
        });
      }
      if (!cubreDesde || f.fecha < cubreDesde) cubreDesde = f.fecha;
    }
  }
  return { dias, cubreDesde };
}

/** Cómo se estimó el último día con dato (lo que el usuario ve como "fuente de la lluvia"). */
export function resumenFuente(est: EstimacionRango): LluviaEstimacion {
  const fechas = [...est.dias.keys()].sort();
  const ultima = fechas.length ? est.dias.get(fechas[fechas.length - 1]) : undefined;
  if (!ultima) {
    return {
      origen: null,
      estaciones: null,
      distanciaMinKm: null,
      distanciaMaxKm: null,
      fuente: null,
    };
  }
  return {
    origen: ultima.origen,
    estaciones: ultima.estaciones,
    distanciaMinKm: ultima.distanciaMinKm,
    distanciaMaxKm: ultima.distanciaMaxKm,
    fuente: ultima.origen === 'estaciones' ? INTA_FUENTE : CHIRPS_FUENTE,
  };
}
