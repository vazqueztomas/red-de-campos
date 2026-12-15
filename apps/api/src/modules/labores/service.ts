import { campanaDe } from '@campos/shared/campana';
import type { Labor, LaboresQuery, LaboresResponse, LaborInput } from '@campos/shared/labores';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { labores, lotes } from '../../db/schema';
import { AppError } from '../../http/errors';
import { hoyAr } from '../clima/series';
import { getCampaignStartMonth } from '../lluvias/acumulados';

type LaborRow = typeof labores.$inferSelect;

function serialize(row: LaborRow, loteNombre: string): Labor {
  return {
    id: row.id,
    campoId: row.campoId,
    loteId: row.loteId,
    loteNombre,
    campana: row.campana,
    tipo: row.tipo as Labor['tipo'],
    estado: row.estado as Labor['estado'],
    fecha: row.fecha,
    fechaFin: row.fechaFin,
    cultivo: row.cultivo,
    nota: row.nota,
    detalle: row.detalle as Labor['detalle'],
    createdAt: row.createdAt.toISOString(),
  };
}

/** Crea o actualiza una labor. Idempotente: el UUID lo genera el cliente (cola offline). */
export async function upsertLabor(
  db: DbOrTx,
  p: { userId: string; campoId: string; laborId: string; input: LaborInput },
): Promise<{ labor: Labor; created: boolean }> {
  const { campoId, laborId, input } = p;
  const [lote] = await db
    .select({ id: lotes.id, name: lotes.name })
    .from(lotes)
    .where(and(eq(lotes.id, input.loteId), eq(lotes.campoId, campoId)));
  if (!lote) throw new AppError('invalid_lote', 400, 'El lote no pertenece al campo');

  const [existing] = await db.select().from(labores).where(eq(labores.id, laborId));
  if (existing && existing.campoId !== campoId) throw new AppError('not_found', 404, 'No existe');

  const campana = campanaDe(input.fecha, await getCampaignStartMonth(db, campoId));
  const values = {
    loteId: input.loteId,
    campana,
    tipo: input.tipo,
    estado: input.estado,
    fecha: input.fecha,
    fechaFin: input.fechaFin ?? null,
    cultivo: input.cultivo || null,
    nota: input.nota,
    detalle: input.detalle as Record<string, string | number>,
  };
  if (existing) {
    const [row] = await db.update(labores).set(values).where(eq(labores.id, laborId)).returning();
    return { labor: serialize(row!, lote.name), created: false };
  }
  const [row] = await db
    .insert(labores)
    .values({ id: laborId, campoId, createdBy: p.userId, ...values })
    .returning();
  return { labor: serialize(row!, lote.name), created: true };
}

export async function deleteLabor(db: DbOrTx, campoId: string, laborId: string): Promise<void> {
  await db.delete(labores).where(and(eq(labores.id, laborId), eq(labores.campoId, campoId)));
}

export async function listLabores(
  db: DbOrTx,
  campoId: string,
  q: LaboresQuery,
  now: Date,
): Promise<LaboresResponse> {
  const campanaActual = campanaDe(hoyAr(now), await getCampaignStartMonth(db, campoId));
  const rows = await db
    .select({ l: labores, loteNombre: lotes.name })
    .from(labores)
    .innerJoin(lotes, eq(lotes.id, labores.loteId))
    .where(
      and(
        eq(labores.campoId, campoId),
        q.campana ? eq(labores.campana, q.campana) : undefined,
        q.loteId ? eq(labores.loteId, q.loteId) : undefined,
        q.tipo ? eq(labores.tipo, q.tipo) : undefined,
        q.estado ? eq(labores.estado, q.estado) : undefined,
      ),
    )
    .orderBy(labores.fecha, labores.createdAt);
  const camps = await db
    .selectDistinct({ c: labores.campana })
    .from(labores)
    .where(eq(labores.campoId, campoId))
    .orderBy(desc(labores.campana));
  const campanas = [...new Set([campanaActual, ...camps.map((x) => x.c)])].sort().reverse();
  return { labores: rows.map((r) => serialize(r.l, r.loteNombre)), campanas, campanaActual };
}

/** Labores planificadas para una fecha, con el campo y el lote (para el aviso diario). */
export function laboresPlanificadasPara(db: DbOrTx, fecha: string) {
  return db
    .select({
      id: labores.id,
      campoId: labores.campoId,
      tipo: labores.tipo,
      loteNombre: lotes.name,
    })
    .from(labores)
    .innerJoin(lotes, eq(lotes.id, labores.loteId))
    .where(and(eq(labores.estado, 'planificada'), sql`${labores.fecha} = ${fecha}`));
}
