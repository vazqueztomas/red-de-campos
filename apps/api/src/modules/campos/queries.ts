import { and, eq, getTableColumns, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { DbOrTx } from '../../db/client';
import { adminAreas, campos } from '../../db/schema';
import { type GeoPoint, geoJson } from '../../db/types/geography';

const area1 = alias(adminAreas, 'area1');
const area2 = alias(adminAreas, 'area2');

/**
 * Columnas de un campo listas para serializar: las ubicaciones salen como GeoJSON
 * (`ST_AsGeoJSON`), más nombres de provincia/partido y del responsable.
 */
export const campoColumns = {
  ...getTableColumns(campos),
  location: geoJson<GeoPoint>(campos.location),
  locationPublic: geoJson<GeoPoint>(campos.locationPublic),
  area1Name: area1.name,
  area2Name: area2.name,
  responsableNombre: sql<string | null>`(
    SELECT u.nombre FROM campo_members m JOIN users u ON u.id = m.user_id
    WHERE m.campo_id = ${campos.id} AND m.role = 'responsable'
    ORDER BY m.created_at, u.id LIMIT 1
  )`,
};

/** `SELECT <campoColumns> FROM campos LEFT JOIN áreas`, sin filtros: agregar `.where(...)`. */
export function selectCampos(db: DbOrTx) {
  return db
    .select(campoColumns)
    .from(campos)
    .leftJoin(area1, eq(area1.id, campos.area1Id))
    .leftJoin(area2, eq(area2.id, campos.area2Id));
}

export type CampoRow =
  Awaited<ReturnType<typeof getCampoRow>> extends infer R ? NonNullable<R> : never;

/** Un campo no borrado por id, o null. */
export async function getCampoRow(db: DbOrTx, campoId: string) {
  const [row] = await selectCampos(db).where(and(eq(campos.id, campoId), isNull(campos.deletedAt)));
  return row ?? null;
}
