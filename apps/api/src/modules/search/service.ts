import { SEARCH_PAGE_SIZE, type SearchQuery, type SearchResponse } from '@campos/shared/search';
import { inArray, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { campos } from '../../db/schema';
import { selectCampos } from '../campos/queries';
import { toPublicCampo } from '../campos/serializers';
import { sameSandboxSql } from '../demo/scope';

/** Distancia en metros -> km redondeados a 5 km (nunca la distancia exacta). */
export const roundKmTo5 = (meters: number) => Math.round(meters / 1000 / 5) * 5;

/** Escapa `%`, `_` y `\` para usar el texto dentro de un LIKE. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Búsqueda por nombre (trigramas, sin tildes ni mayúsculas, tolera errores de tipeo), localidad
 * y/o cercanía a un punto. Excluye ocultos y borrados. Devuelve fichas PÚBLICAS.
 * Dos pasos: (1) ids ordenados con distancia y similitud, (2) filas con `selectCampos` y
 * `toPublicCampo`, así nunca se arma una fila de campo a mano.
 */
export async function searchCampos(
  db: Db,
  input: SearchQuery,
  viewer: { email: string },
): Promise<SearchResponse> {
  const { q, lat, lng, area1Id, area2Id, offset } = input;
  const hasPoint = lat !== undefined && lng !== undefined;
  const point = hasPoint ? sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography` : null;
  const qNorm = q ? sql`immutable_unaccent(${q}::text)` : null;

  // Usuarios reales no ven campos demo y viceversa.
  const conds = [
    sql`${campos.deletedAt} IS NULL`,
    sql`${campos.hidden} = false`,
    sameSandboxSql(viewer),
  ];
  if (qNorm) {
    conds.push(
      sql`(immutable_unaccent(${campos.name}) % ${qNorm}
        OR immutable_unaccent(${campos.localidad}) ILIKE '%' || immutable_unaccent(${escapeLike(q ?? '')}::text) || '%')`,
    );
  }
  if (point) {
    conds.push(sql`ST_DWithin(${campos.locationPublic}, ${point}, ${input.radiusKm * 1000})`);
  }
  if (area1Id) conds.push(sql`${campos.area1Id} = ${area1Id}`);
  if (area2Id) conds.push(sql`${campos.area2Id} = ${area2Id}`);

  const distExpr = point ? sql`ST_Distance(${campos.locationPublic}, ${point})` : sql`NULL::float8`;
  const order: SQL[] = [];
  if (qNorm) order.push(sql`similarity(immutable_unaccent(${campos.name}), ${qNorm}) DESC`);
  if (point) order.push(sql`dist_m ASC`);
  order.push(sql`${campos.name} ASC`, sql`${campos.id} ASC`);

  const { rows } = await db.execute<{ id: string; dist_m: number | null }>(sql`
    SELECT ${campos.id} AS id, ${distExpr} AS dist_m
    FROM ${campos}
    WHERE ${sql.join(conds, sql` AND `)}
    ORDER BY ${sql.join(order, sql`, `)}
    LIMIT ${SEARCH_PAGE_SIZE + 1} OFFSET ${offset}
  `);

  const hasMore = rows.length > SEARCH_PAGE_SIZE;
  const page = rows.slice(0, SEARCH_PAGE_SIZE);
  if (page.length === 0) return { items: [], offset, hasMore: false };

  const full = await selectCampos(db).where(
    inArray(
      campos.id,
      page.map((r) => r.id),
    ),
  );
  const byId = new Map(full.map((r) => [r.id, r]));
  const items = page.flatMap((r) => {
    const row = byId.get(r.id);
    if (!row) return [];
    return [
      toPublicCampo(
        row,
        r.dist_m === null ? {} : { distanciaKmAprox: roundKmTo5(Number(r.dist_m)) },
      ),
    ];
  });
  return { items, offset, hasMore };
}
