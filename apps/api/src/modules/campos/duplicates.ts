import type { CheckDuplicatesInput } from '@campos/shared/campos';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { campos } from '../../db/schema';
import { makePoint } from '../../db/types/geography';
import { sameSandboxSql } from '../demo/scope';
import { selectCampos } from './queries';

export const DUPLICATE_RADIUS_M = 2000;
export const DUPLICATE_SIMILARITY = 0.4;

/**
 * Campos a menos de 2 km con nombre parecido (trigramas, sin tildes). Compara contra la ubicación
 * REAL (solo del lado del servidor); la respuesta se arma con `toPublicCampo`. Los ocultos no cuentan.
 */
export async function findDuplicates(
  db: DbOrTx,
  input: CheckDuplicatesInput,
  viewer: { email: string },
) {
  const sim = sql`similarity(immutable_unaccent(${campos.name}), immutable_unaccent(${input.name}))`;
  return selectCampos(db)
    .where(
      and(
        isNull(campos.deletedAt),
        eq(campos.hidden, false),
        sameSandboxSql(viewer),
        sql`ST_DWithin(${campos.location}, ${makePoint(input.location.lng, input.location.lat)}, ${DUPLICATE_RADIUS_M})`,
        sql`${sim} > ${DUPLICATE_SIMILARITY}`,
      ),
    )
    .orderBy(sql`${sim} DESC`)
    .limit(5);
}
