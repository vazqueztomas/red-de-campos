import type {
  ClimaQuery,
  ClimaResponse,
  ClimaResumen,
  ClimaVentana,
  LluviaEstimacion,
} from '@campos/shared/clima';
import { and, avg, eq, gte, lte, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { climaCeldas, climaDiario, lluvias } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { Jobs } from '../jobs';
import { estimarLluvia, requestLluviaSync, resumenFuente } from '../lluvia-estimada/service';
import { getCampaignStartMonth } from '../lluvias/acumulados';
import type { ClimaProvider } from './provider';
import {
  addDays,
  addYears,
  agrupar,
  type DiaCombinado,
  diffDays,
  hoyAr,
  lluviaDelDia,
  ventana,
} from './series';

export const CLIMA_SYNC = 'clima_sync';
export interface ClimaSyncJob {
  celdaId: string;
}

/** Años de historia que se traen la primera vez que se consulta una celda. */
export const BACKFILL_YEARS = 10;
/** Días finales que se vuelven a pedir en cada sincronización (el proveedor corrige lo reciente). */
export const REFRESH_DAYS = 10;
/** Una celda sincronizada hace menos que esto no se vuelve a pedir. */
const STALE_MS = 20 * 3_600_000;
const MAX_SPAN_DAYS = 366 * 20;
const LLUVIA_FUERTE_MM = 10;
const UPSERT_CHUNK = 500;

type CeldaRow = typeof climaCeldas.$inferSelect;

/** Celda del proveedor que contiene el punto (se crea si no existe). */
export async function ensureCelda(
  db: DbOrTx,
  provider: ClimaProvider,
  point: { lat: number; lng: number },
): Promise<CeldaRow> {
  const c = provider.celdaDe(point);
  await db
    .insert(climaCeldas)
    .values({ fuente: provider.id, lat: c.lat, lng: c.lng })
    .onConflictDoNothing();
  const [row] = await db
    .select()
    .from(climaCeldas)
    .where(
      and(
        eq(climaCeldas.fuente, provider.id),
        eq(climaCeldas.lat, c.lat),
        eq(climaCeldas.lng, c.lng),
      ),
    );
  return row;
}

const isStale = (c: CeldaRow, now: Date) =>
  !c.syncedAt || now.getTime() - c.syncedAt.getTime() > STALE_MS;

/** Encola la sincronización de la celda si hace falta (una vez por día y celda). */
export async function requestSync(jobs: Jobs, celda: CeldaRow, now: Date): Promise<void> {
  if (!isStale(celda, now)) return;
  await jobs.enqueue<ClimaSyncJob>(
    CLIMA_SYNC,
    { celdaId: celda.id },
    { singletonKey: `${celda.id}:${hoyAr(now)}`, retryLimit: 3, retryBackoff: true },
  );
}

/** Trae del proveedor lo que falta de la celda (o los últimos días) y lo guarda. */
export async function syncCelda(
  db: DbOrTx,
  provider: ClimaProvider,
  celdaId: string,
  now: Date,
): Promise<{ dias: number }> {
  const [celda] = await db.select().from(climaCeldas).where(eq(climaCeldas.id, celdaId));
  if (!celda) return { dias: 0 };
  const ayer = addDays(hoyAr(now), -1);
  const desde = celda.hasta
    ? addDays(celda.hasta, -REFRESH_DAYS)
    : addYears(hoyAr(now), -BACKFILL_YEARS);
  if (desde > ayer) return { dias: 0 };

  const dias = await provider.fetchDaily({ lat: celda.lat, lng: celda.lng }, desde, ayer);
  const conDato = dias.filter(
    (d) => d.lluviaMm != null || d.tmax != null || d.humedadSuperficial != null,
  );
  for (let i = 0; i < conDato.length; i += UPSERT_CHUNK) {
    await db
      .insert(climaDiario)
      .values(conDato.slice(i, i + UPSERT_CHUNK).map((d) => ({ celdaId, ...d })))
      .onConflictDoUpdate({
        target: [climaDiario.celdaId, climaDiario.fecha],
        set: {
          lluviaMm: sql`excluded.lluvia_mm`,
          tmax: sql`excluded.tmax`,
          tmin: sql`excluded.tmin`,
          humedadSuperficial: sql`excluded.humedad_superficial`,
          humedadRaices: sql`excluded.humedad_raices`,
        },
      });
  }
  const fechas = conDato.map((d) => d.fecha);
  const min = fechas[0];
  const max = fechas[fechas.length - 1];
  await db
    .update(climaCeldas)
    .set({
      desde: celda.desde && (!min || celda.desde < min) ? celda.desde : (min ?? celda.desde),
      hasta: celda.hasta && (!max || celda.hasta > max) ? celda.hasta : (max ?? celda.hasta),
      syncedAt: now,
    })
    .where(eq(climaCeldas.id, celdaId));
  return { dias: conDato.length };
}

/** Celdas que no se sincronizaron hoy (las consultó alguien alguna vez). */
export async function listStaleCeldas(db: DbOrTx, now: Date): Promise<CeldaRow[]> {
  const rows = await db.select().from(climaCeldas);
  return rows.filter((c) => isStale(c, now));
}

/** Días [desde, hasta] con la estimación de la celda y, si corresponde, lo cargado en el campo. */
async function loadDias(
  db: DbOrTx,
  celdaId: string,
  campoId: string,
  desde: string,
  hasta: string,
  incluyePluviometros: boolean,
  punto: { lat: number; lng: number },
): Promise<{ dias: DiaCombinado[]; lluvia: LluviaEstimacion }> {
  const sat = await db
    .select()
    .from(climaDiario)
    .where(
      and(
        eq(climaDiario.celdaId, celdaId),
        gte(climaDiario.fecha, desde),
        lte(climaDiario.fecha, hasta),
      ),
    );
  const satBy = new Map(sat.map((r) => [r.fecha, r]));
  const userBy = new Map<string, number>();
  if (incluyePluviometros) {
    // Varios pluviómetros el mismo día: el dato del campo es el promedio.
    const rows = await db
      .select({ fecha: lluvias.fecha, mm: avg(lluvias.mm).mapWith(Number) })
      .from(lluvias)
      .where(
        and(eq(lluvias.campoId, campoId), gte(lluvias.fecha, desde), lte(lluvias.fecha, hasta)),
      )
      .groupBy(lluvias.fecha);
    for (const r of rows) userBy.set(r.fecha, Math.round(r.mm * 10) / 10);
  }
  // Lluvia estimada: estaciones de INTA cercanas (o CHIRPS). Antes de que la zona tenga esos datos
  // se usa lo histórico de NASA POWER; después, un día sin estimación queda sin dato.
  const est = await estimarLluvia(db, punto, desde, hasta);
  const out: DiaCombinado[] = [];
  for (let f = desde; f <= hasta; f = addDays(f, 1)) {
    const s = satBy.get(f);
    const e = est.dias.get(f);
    const u = userBy.get(f) ?? null;
    if (!s && !e && u == null) continue;
    const historico = !est.cubreDesde || f < est.cubreDesde;
    out.push({
      fecha: f,
      estimadaMm: e ? e.mm : historico ? (s?.lluviaMm ?? null) : null,
      pluviometroMm: u,
      tmax: s?.tmax ?? null,
      tmin: s?.tmin ?? null,
      humedadSuperficial: s?.humedadSuperficial ?? null,
      humedadRaices: s?.humedadRaices ?? null,
    });
  }
  return { dias: out, lluvia: resumenFuente(est) };
}

export interface ClimaContext {
  db: DbOrTx;
  provider: ClimaProvider;
  jobs: Jobs;
  now: Date;
  campoId: string;
  /** Ubicación PÚBLICA del campo: la celda (unos 50 km) se calcula sobre el punto desplazado. */
  locationPublic: { lat: number; lng: number };
  incluyePluviometros: boolean;
}

async function prepare(ctx: ClimaContext) {
  const celda = await ensureCelda(ctx.db, ctx.provider, ctx.locationPublic);
  await requestSync(ctx.jobs, celda, ctx.now);
  await requestLluviaSync(ctx.db, ctx.jobs, ctx.now);
  return { celda, estado: celda.hasta ? ('ok' as const) : ('cargando' as const) };
}

export async function getClima(ctx: ClimaContext, q: ClimaQuery): Promise<ClimaResponse> {
  const hoy = hoyAr(ctx.now);
  const hasta = q.hasta ?? hoy;
  const desde = q.desde ?? addDays(hasta, -364);
  if (desde > hasta) {
    throw new AppError('validation_error', 400, '`desde` no puede ser posterior a `hasta`');
  }
  if (diffDays(desde, hasta) > MAX_SPAN_DAYS) {
    throw new AppError('range_too_large', 400, 'El rango máximo es de 20 años');
  }
  const { celda, estado } = await prepare(ctx);
  const { dias, lluvia } = await loadDias(
    ctx.db,
    celda.id,
    ctx.campoId,
    desde,
    hasta,
    ctx.incluyePluviometros,
    ctx.locationPublic,
  );
  const startMonth = await getCampaignStartMonth(ctx.db, ctx.campoId);
  return {
    fuente: ctx.provider.fuente,
    lluvia,
    estado,
    actualizadoHasta: celda.hasta,
    agrupar: q.agrupar,
    desde,
    hasta,
    incluyePluviometros: ctx.incluyePluviometros,
    serie: agrupar(dias, q.agrupar, startMonth, ctx.incluyePluviometros),
  };
}

/** Días [desde, hasta] combinados (pluviómetro manda, si no la estimación) para otros módulos. */
export async function getDias(ctx: ClimaContext, desde: string, hasta: string) {
  const { celda, estado } = await prepare(ctx);
  const { dias, lluvia } = await loadDias(
    ctx.db,
    celda.id,
    ctx.campoId,
    desde,
    hasta,
    ctx.incluyePluviometros,
    ctx.locationPublic,
  );
  return {
    fuente: ctx.provider.fuente,
    lluvia,
    estado,
    actualizadoHasta: celda.hasta,
    dias,
  };
}

const VENTANAS = [7, 30, 90] as const;
/** Años anteriores que se promedian para la "normal" de una ventana. */
const NORMAL_YEARS = BACKFILL_YEARS;
const NORMAL_MIN_YEARS = 3;

/** Condiciones previas a una fecha: lluvia reciente, días sin lluvia fuerte, humedad del suelo. */
export async function getResumen(ctx: ClimaContext, fecha?: string): Promise<ClimaResumen> {
  const f = fecha ?? hoyAr(ctx.now);
  const { celda, estado } = await prepare(ctx);
  const inicio = addYears(f, -NORMAL_YEARS);
  const { dias: lista, lluvia } = await loadDias(
    ctx.db,
    celda.id,
    ctx.campoId,
    addDays(inicio, -90),
    f,
    ctx.incluyePluviometros,
    ctx.locationPublic,
  );
  const dias = new Map(lista.map((d) => [d.fecha, d]));

  const ventanas: ClimaVentana[] = VENTANAS.map((n) => {
    const desde = addDays(f, -(n - 1));
    const actual = ventana(dias, desde, f);
    // Normal: solo la estimación satelital (lo cargado no existe para años viejos), años completos.
    const anteriores: number[] = [];
    for (let y = 1; y <= NORMAL_YEARS; y++) {
      const h = addYears(f, -y);
      const d = addDays(h, -(n - 1));
      let suma = 0;
      let cubiertos = 0;
      for (let x = d; x <= h; x = addDays(x, 1)) {
        const v = dias.get(x)?.estimadaMm;
        if (v != null) {
          suma += v;
          cubiertos++;
        }
      }
      if (cubiertos >= n * 0.9) anteriores.push(suma);
    }
    return {
      dias: n,
      ...actual,
      lluviaNormalMm:
        anteriores.length >= NORMAL_MIN_YEARS
          ? Math.round((anteriores.reduce((a, b) => a + b, 0) / anteriores.length) * 10) / 10
          : null,
    };
  });

  let ultimaLluviaFuerte: string | null = null;
  for (let i = lista.length - 1; i >= 0; i--) {
    const v = lluviaDelDia(lista[i]);
    if (v != null && v >= LLUVIA_FUERTE_MM) {
      ultimaLluviaFuerte = lista[i].fecha;
      break;
    }
  }

  const ultimoHasta = (key: 'humedadSuperficial' | 'humedadRaices', hasta: string) => {
    for (let x = hasta, n = 0; n < 15; x = addDays(x, -1), n++) {
      const v = dias.get(x)?.[key];
      if (v != null) return v;
    }
    return null;
  };

  const temps: number[] = [];
  for (let x = addDays(f, -29); x <= f; x = addDays(x, 1)) {
    const d = dias.get(x);
    if (d?.tmax != null && d.tmin != null) temps.push((d.tmax + d.tmin) / 2);
  }

  return {
    fuente: ctx.provider.fuente,
    lluvia,
    estado,
    fecha: f,
    actualizadoHasta: celda.hasta,
    incluyePluviometros: ctx.incluyePluviometros,
    ventanas,
    ultimaLluviaFuerte,
    diasDesdeLluviaFuerte: ultimaLluviaFuerte ? diffDays(ultimaLluviaFuerte, f) : null,
    tmediaProm30: temps.length
      ? Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10
      : null,
    humedadSuperficial: {
      actual: ultimoHasta('humedadSuperficial', f),
      hace30Dias: ultimoHasta('humedadSuperficial', addDays(f, -30)),
    },
    humedadRaices: {
      actual: ultimoHasta('humedadRaices', f),
      hace30Dias: ultimoHasta('humedadRaices', addDays(f, -30)),
    },
  };
}
