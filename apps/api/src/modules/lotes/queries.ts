import { and, asc, eq, getTableColumns, inArray } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { cultivosCampana, lotes } from '../../db/schema';
import { type GeoPoint, type GeoPolygon, geoJson } from '../../db/types/geography';

/** Columnas de un lote listas para serializar (`geom`/`punto` como GeoJSON). */
export const loteColumns = {
  ...getTableColumns(lotes),
  geom: geoJson<GeoPolygon>(lotes.geom),
  punto: geoJson<GeoPoint>(lotes.punto),
};

export type LoteRow = Omit<typeof lotes.$inferSelect, 'geom' | 'punto'> & {
  geom: GeoPolygon | null;
  punto: GeoPoint | null;
};
export type CultivoRow = typeof cultivosCampana.$inferSelect;
export type LoteConCultivos = LoteRow & { cultivosActuales: CultivoRow[] };

export async function getLoteRow(db: DbOrTx, loteId: string): Promise<LoteRow | null> {
  const [row] = await db.select(loteColumns).from(lotes).where(eq(lotes.id, loteId));
  return row ?? null;
}

export function listLotes(db: DbOrTx, campoId: string): Promise<LoteRow[]> {
  return db
    .select(loteColumns)
    .from(lotes)
    .where(eq(lotes.campoId, campoId))
    .orderBy(asc(lotes.createdAt), asc(lotes.id));
}

/**
 * Lotes del campo, cada uno con sus cultivos de la campaña dada (`cultivosActuales`; más de uno
 * si hay doble cultivo). Pensado para la ficha completa (5.9). El llamador ya autorizó el acceso.
 */
export async function getLotesConCultivoActual(
  db: DbOrTx,
  campoId: string,
  campana: string,
): Promise<LoteConCultivos[]> {
  const rows = await listLotes(db, campoId);
  if (rows.length === 0) return [];
  const cultivos = await db
    .select()
    .from(cultivosCampana)
    .where(
      and(
        inArray(
          cultivosCampana.loteId,
          rows.map((l) => l.id),
        ),
        eq(cultivosCampana.campana, campana),
      ),
    )
    .orderBy(asc(cultivosCampana.fechaSiembra), asc(cultivosCampana.cultivo));
  return rows.map((l) => ({
    ...l,
    cultivosActuales: cultivos.filter((c) => c.loteId === l.id),
  }));
}
