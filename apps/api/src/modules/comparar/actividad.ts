import type { CompararActividad } from '@campos/shared/comparar';
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import {
  analisisSuelo,
  cultivosCampana,
  labores,
  lotes,
  novedades,
  visitas,
} from '../../db/schema';
import { addDays } from '../clima/series';
import { rangoCampana } from './calc';

const r1 = (v: number) => Math.round(v * 10) / 10;

export interface ActividadOpts {
  campoId: string;
  campanas: string[];
  startMonth: number;
  /** Quien lee; si no puede ver todas las visitas, solo se cuentan las suyas. */
  userId: string;
  veTodasLasVisitas: boolean;
}

/** Actividad del campo por campaña (misma lista y orden que `campanas`). */
export async function getActividad(db: DbOrTx, o: ActividadOpts): Promise<CompararActividad[]> {
  if (o.campanas.length === 0) return [];

  const cultivos = await db
    .select({
      loteId: lotes.id,
      campana: cultivosCampana.campana,
      cultivo: cultivosCampana.cultivo,
      rindeKgHa: cultivosCampana.rindeKgHa,
      ha: lotes.superficieHa,
    })
    .from(cultivosCampana)
    .innerJoin(lotes, eq(lotes.id, cultivosCampana.loteId))
    .where(and(eq(lotes.campoId, o.campoId), inArray(cultivosCampana.campana, o.campanas)));

  const labs = await db
    .select({
      campana: labores.campana,
      tipo: labores.tipo,
      estado: labores.estado,
      n: sql<number>`count(*)::int`,
    })
    .from(labores)
    .where(and(eq(labores.campoId, o.campoId), inArray(labores.campana, o.campanas)))
    .groupBy(labores.campana, labores.tipo, labores.estado);

  const out: CompararActividad[] = [];
  for (const campana of o.campanas) {
    const { desde, hasta } = rangoCampana(campana, o.startMonth);
    const siguiente = addDays(hasta, 1);
    const [v] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(visitas)
      .where(
        and(
          eq(visitas.campoId, o.campoId),
          eq(visitas.estado, 'activa'),
          gte(visitas.visitadaAt, new Date(`${desde}T03:00:00Z`)),
          lt(visitas.visitadaAt, new Date(`${siguiente}T03:00:00Z`)),
          o.veTodasLasVisitas ? undefined : eq(visitas.authorId, o.userId),
        ),
      );
    const [n] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(novedades)
      .where(
        and(
          eq(novedades.campoId, o.campoId),
          gte(novedades.fecha, desde),
          lt(novedades.fecha, siguiente),
        ),
      );
    const [a] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(analisisSuelo)
      .where(
        and(
          eq(analisisSuelo.campoId, o.campoId),
          gte(analisisSuelo.fecha, desde),
          lt(analisisSuelo.fecha, siguiente),
        ),
      );

    const hechas: Record<string, number> = {};
    let planificadas = 0;
    for (const l of labs) {
      if (l.campana !== campana) continue;
      if (l.estado === 'hecha') hechas[l.tipo] = (hechas[l.tipo] ?? 0) + l.n;
      else planificadas += l.n;
    }

    const delaCampana = cultivos.filter((c) => c.campana === campana);
    const grupos = new Map<string, typeof delaCampana>();
    for (const c of delaCampana) grupos.set(c.cultivo, [...(grupos.get(c.cultivo) ?? []), c]);
    const porCultivo = [...grupos]
      .map(([cultivo, cs]) => ({
        cultivo,
        lotes: new Set(cs.map((c) => c.loteId)).size,
        ha: sumaHa(cs),
        rindeKgHa: rindePonderado(cs),
      }))
      .sort((x, y) => (y.ha ?? 0) - (x.ha ?? 0) || x.cultivo.localeCompare(y.cultivo));

    out.push({
      campana,
      laboresHechas: hechas,
      laboresPlanificadas: planificadas,
      visitas: v?.n ?? 0,
      novedades: n?.n ?? 0,
      analisisSuelo: a?.n ?? 0,
      lotesConCultivo: new Set(delaCampana.map((c) => c.loteId)).size,
      haSembradas: sumaHa(delaCampana),
      rindePromedioKgHa: rindePonderado(delaCampana),
      porCultivo,
    });
  }
  return out;
}

type Fila = { loteId: string; ha: number | null; rindeKgHa: number | null };

/** Superficie de lotes distintos (un lote con dos cultivos cuenta una vez). */
function sumaHa(cs: Fila[]): number | null {
  const porLote = new Map<string, number>();
  for (const c of cs) if (c.ha != null) porLote.set(c.loteId, c.ha);
  if (porLote.size === 0) return null;
  return r1([...porLote.values()].reduce((a, b) => a + b, 0));
}

/** Rinde ponderado por superficie; promedio simple si ningún lote con rinde tiene superficie. */
export function rindePonderado(cs: Fila[]): number | null {
  const con = cs.filter((c) => c.rindeKgHa != null);
  if (con.length === 0) return null;
  const conHa = con.filter((c) => c.ha != null && c.ha > 0);
  if (conHa.length > 0) {
    const ha = conHa.reduce((a, c) => a + (c.ha as number), 0);
    return Math.round(
      conHa.reduce((a, c) => a + (c.rindeKgHa as number) * (c.ha as number), 0) / ha,
    );
  }
  return Math.round(con.reduce((a, c) => a + (c.rindeKgHa as number), 0) / con.length);
}
