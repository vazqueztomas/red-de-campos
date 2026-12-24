import { campanaDe } from '@campos/shared/campana';
import type { CompararCultivo, CompararLote, CompararResponse } from '@campos/shared/comparar';
import { asc, eq } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { cultivosCampana, lotes } from '../../db/schema';
import { addYears, hoyAr } from '../clima/series';
import { type ClimaContext, getDias } from '../clima/service';
import { getCampaignStartMonth } from '../lluvias/acumulados';
import { getActividad } from './actividad';
import {
  calcCampana,
  calcCiclo,
  calcNormal,
  campanaDesplazada,
  type DiasMap,
  rangoCampana,
} from './calc';

/** Campañas recientes que siempre se ofrecen (la historia satelital llega a 10 años). */
const HISTORIA = 10;
const POR_DEFECTO = 3;
const MAX_ANIOS = 20;

export async function getComparacion(
  db: DbOrTx,
  ctx: ClimaContext,
  seleccion: string[],
  quien: { userId: string; veTodasLasVisitas: boolean },
): Promise<CompararResponse> {
  const startMonth = await getCampaignStartMonth(db, ctx.campoId);
  const hoy = hoyAr(ctx.now);
  const actual = campanaDe(hoy, startMonth);

  const cultivos = await db
    .select({
      loteId: lotes.id,
      nombre: lotes.name,
      campana: cultivosCampana.campana,
      cultivo: cultivosCampana.cultivo,
      fechaSiembra: cultivosCampana.fechaSiembra,
      fechaCosecha: cultivosCampana.fechaCosecha,
      rindeKgHa: cultivosCampana.rindeKgHa,
    })
    .from(cultivosCampana)
    .innerJoin(lotes, eq(lotes.id, cultivosCampana.loteId))
    .where(eq(lotes.campoId, ctx.campoId))
    .orderBy(asc(lotes.name), asc(cultivosCampana.campana));

  const recientes = Array.from({ length: HISTORIA }, (_, i) =>
    campanaDesplazada(actual, i, startMonth),
  );
  const disponibles = [...new Set([...recientes, ...cultivos.map((c) => c.campana)])].sort((a, b) =>
    b.localeCompare(a),
  );
  const elegidas = seleccion.length
    ? seleccion
    : Array.from({ length: POR_DEFECTO }, (_, i) => campanaDesplazada(actual, i, startMonth));

  const piso = addYears(hoy, -MAX_ANIOS);
  const inicios = [
    rangoCampana(recientes[HISTORIA - 1], startMonth).desde,
    ...elegidas.map((c) => rangoCampana(c, startMonth).desde),
    ...cultivos.flatMap((c) => (c.fechaSiembra ? [c.fechaSiembra] : [])),
  ];
  const desde =
    inicios.reduce((a, b) => (b < a ? b : a)) < piso
      ? piso
      : inicios.reduce((a, b) => (b < a ? b : a));

  const { fuente, estado, dias } = await getDias(ctx, desde, hoy);
  const map: DiasMap = new Map(dias.map((d) => [d.fecha, d]));

  const porLote = new Map<string, CompararLote>();
  for (const c of cultivos) {
    if (!elegidas.includes(c.campana)) continue;
    const ciclo = calcCiclo(c.fechaSiembra, c.fechaCosecha, map, hoy);
    const item: CompararCultivo = {
      campana: c.campana,
      cultivo: c.cultivo,
      fechaSiembra: c.fechaSiembra,
      fechaCosecha: c.fechaCosecha,
      rindeKgHa: c.rindeKgHa,
      cicloMm: ciclo.mm,
      cicloEstimado: ciclo.estimado,
    };
    const lote = porLote.get(c.loteId);
    if (lote) lote.cultivos.push(item);
    else porLote.set(c.loteId, { loteId: c.loteId, nombre: c.nombre, cultivos: [item] });
  }

  return {
    fuente,
    estado,
    incluyePluviometros: true,
    campanaActual: actual,
    disponibles,
    campanas: elegidas.map((c) => calcCampana(c, map, startMonth, hoy)),
    normal: calcNormal(recientes, map, startMonth, hoy),
    lotes: [...porLote.values()],
    actividad: await getActividad(db, {
      campoId: ctx.campoId,
      campanas: elegidas,
      startMonth,
      ...quien,
    }),
  };
}
