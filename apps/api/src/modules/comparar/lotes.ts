import { campanaDe } from '@campos/shared/campana';
import type {
  CompararAnalisis,
  CompararLoteDetalle,
  CompararLotesResponse,
} from '@campos/shared/comparar';
import { MAX_LOTES_COMPARAR } from '@campos/shared/comparar';
import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import {
  analisisSuelo,
  cultivosCampana,
  labores,
  lotes,
  novedades,
  visitas,
} from '../../db/schema';
import { AppError } from '../../http/errors';
import { addDays, hoyAr } from '../clima/series';
import { getCampaignStartMonth } from '../lluvias/acumulados';
import { campanaDesplazada, rangoCampana } from './calc';

const HISTORIA = 10;

export interface LotesOpts {
  campoId: string;
  ids: string[];
  campana?: string;
  now: Date;
  userId: string;
  veTodasLasVisitas: boolean;
}

/** Lotes del campo lado a lado en una campaña: ficha, cultivo, rotación, suelo y actividad. */
export async function getComparacionLotes(
  db: DbOrTx,
  o: LotesOpts,
): Promise<CompararLotesResponse> {
  const startMonth = await getCampaignStartMonth(db, o.campoId);
  const actual = campanaDe(hoyAr(o.now), startMonth);
  const campana = o.campana ?? actual;
  const { desde, hasta } = rangoCampana(campana, startMonth);
  const siguiente = addDays(hasta, 1);

  const todos = await db
    .select()
    .from(lotes)
    .where(eq(lotes.campoId, o.campoId))
    .orderBy(asc(lotes.name), asc(lotes.id));
  const elegidos = o.ids.length
    ? o.ids.map((id) => {
        const l = todos.find((x) => x.id === id);
        if (!l) throw new AppError('not_found', 404, 'Lote no encontrado en este campo');
        return l;
      })
    : todos.slice(0, Math.min(2, MAX_LOTES_COMPARAR));
  const ids = elegidos.map((l) => l.id);

  const recientes = Array.from({ length: HISTORIA }, (_, i) =>
    campanaDesplazada(actual, i, startMonth),
  );
  const cultivos = ids.length
    ? await db
        .select()
        .from(cultivosCampana)
        .where(inArray(cultivosCampana.loteId, ids))
        .orderBy(desc(cultivosCampana.campana), asc(cultivosCampana.cultivo))
    : [];
  const analisis = ids.length
    ? await db
        .select()
        .from(analisisSuelo)
        .where(inArray(analisisSuelo.loteId, ids))
        .orderBy(desc(analisisSuelo.fecha), desc(analisisSuelo.createdAt))
    : [];
  const labs = ids.length
    ? await db
        .select({
          loteId: labores.loteId,
          tipo: labores.tipo,
          estado: labores.estado,
          n: sql<number>`count(*)::int`,
        })
        .from(labores)
        .where(and(inArray(labores.loteId, ids), eq(labores.campana, campana)))
        .groupBy(labores.loteId, labores.tipo, labores.estado)
    : [];
  const vis = ids.length
    ? await db
        .select({ loteId: visitas.loteId, n: sql<number>`count(*)::int` })
        .from(visitas)
        .where(
          and(
            inArray(visitas.loteId, ids),
            eq(visitas.estado, 'activa'),
            gte(visitas.visitadaAt, new Date(`${desde}T03:00:00Z`)),
            lt(visitas.visitadaAt, new Date(`${siguiente}T03:00:00Z`)),
            o.veTodasLasVisitas ? undefined : eq(visitas.authorId, o.userId),
          ),
        )
        .groupBy(visitas.loteId)
    : [];
  const nov = ids.length
    ? await db
        .select({ loteId: novedades.loteId, n: sql<number>`count(*)::int` })
        .from(novedades)
        .where(
          and(
            inArray(novedades.loteId, ids),
            gte(novedades.fecha, desde),
            lt(novedades.fecha, siguiente),
          ),
        )
        .groupBy(novedades.loteId)
    : [];

  const detalle: CompararLoteDetalle[] = elegidos.map((l) => {
    const mios = cultivos.filter((c) => c.loteId === l.id);
    const suyos = analisis.filter((a) => a.loteId === l.id);
    const hechas: Record<string, number> = {};
    let planificadas = 0;
    for (const x of labs) {
      if (x.loteId !== l.id) continue;
      if (x.estado === 'hecha') hechas[x.tipo] = (hechas[x.tipo] ?? 0) + x.n;
      else planificadas += x.n;
    }
    return {
      loteId: l.id,
      nombre: l.name,
      codigo: l.codigo,
      superficieHa: l.superficieHa,
      tipoSuelo: l.tipoSuelo,
      serieSuelo: l.serieSuelo,
      aptitud: l.aptitud,
      cultivos: mios
        .filter((c) => c.campana === campana)
        .map((c) => ({
          cultivo: c.cultivo,
          fechaSiembra: c.fechaSiembra,
          fechaCosecha: c.fechaCosecha,
          rindeKgHa: c.rindeKgHa,
        })),
      historial: mios.map((c) => ({
        campana: c.campana,
        cultivo: c.cultivo,
        rindeKgHa: c.rindeKgHa,
      })),
      sueloUltimo: suyos[0] ? aAnalisis(suyos[0]) : null,
      sueloAnterior: suyos[1] ? aAnalisis(suyos[1]) : null,
      analisisTotal: suyos.length,
      laboresHechas: hechas,
      laboresPlanificadas: planificadas,
      visitas: vis.find((x) => x.loteId === l.id)?.n ?? 0,
      novedades: nov.find((x) => x.loteId === l.id)?.n ?? 0,
    };
  });

  const conDatos = (await db
    .select({ c: cultivosCampana.campana })
    .from(cultivosCampana)
    .innerJoin(lotes, eq(lotes.id, cultivosCampana.loteId))
    .where(eq(lotes.campoId, o.campoId))
    .groupBy(cultivosCampana.campana)) as Array<{ c: string }>;
  const disponibles = [...new Set([...recientes, ...conDatos.map((x) => x.c), campana])].sort(
    (a, b) => b.localeCompare(a),
  );

  return {
    campana,
    campanaActual: actual,
    disponibles,
    lotesDisponibles: todos.map((l) => ({ loteId: l.id, nombre: l.name })),
    lotes: detalle,
  };
}

function aAnalisis(a: typeof analisisSuelo.$inferSelect): CompararAnalisis {
  return {
    fecha: a.fecha,
    profundidadDesdeCm: a.profundidadDesdeCm,
    profundidadHastaCm: a.profundidadHastaCm,
    ph: a.ph,
    moPct: a.moPct,
    pPpm: a.pPpm,
    nNitratosPpm: a.nNitratosPpm,
  };
}
