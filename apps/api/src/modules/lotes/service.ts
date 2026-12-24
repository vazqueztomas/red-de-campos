import type {
  CreateCultivoInput,
  CreateLoteInput,
  UpdateCultivoInput,
  UpdateLoteInput,
} from '@campos/shared/lotes';
import { and, count, eq, sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { campos, cultivosCampana, lotes } from '../../db/schema';
import type { GeoPolygon } from '../../db/types/geography';
import { AppError } from '../../http/errors';
import { type CultivoRow, getLoteRow, type LoteRow } from './queries';

const DEFAULT_NAME = 'Lote único';
const RENAMED_DEFAULT = 'General';

/** Valida el polígono con PostGIS y devuelve su superficie en ha (geography). */
async function inspectPolygon(db: DbOrTx, geom: GeoPolygon): Promise<number> {
  const json = JSON.stringify(geom);
  const res = await db.execute<{ valid: boolean; ha: number | null }>(sql`
    SELECT ST_IsValid(g) AS valid, ST_Area(g::geography) / 10000 AS ha
    FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON(${json}::text), 4326) AS g) t`);
  const row = res.rows[0];
  if (!row?.valid) throw new AppError('invalid_geometry', 400, 'El polígono del lote no es válido');
  return Math.round(Number(row.ha) * 100) / 100;
}

export async function getLoteOr404(db: DbOrTx, loteId: string): Promise<LoteRow> {
  const lote = await getLoteRow(db, loteId);
  if (!lote) throw new AppError('not_found', 404, 'Lote no encontrado');
  return lote;
}

/**
 * Crea un lote real. Requiere `modoLotes`; si el campo solo tiene el lote default sin renombrar
 * ("Lote único"), se renombra a "General" (sigue existiendo, para no perder datos viejos).
 */
export async function createLote(
  db: Db,
  campoId: string,
  input: CreateLoteInput,
): Promise<LoteRow> {
  let superficie = input.superficieHa ?? null;
  if (input.geom) {
    const calc = await inspectPolygon(db, input.geom);
    superficie ??= calc;
  }

  const id = await db.transaction(async (tx) => {
    // Bloquea el campo: serializa la creación concurrente y la lectura de modo_lotes.
    const [campo] = await tx
      .select({ modoLotes: campos.modoLotes })
      .from(campos)
      .where(eq(campos.id, campoId))
      .for('update');
    if (!campo) throw new AppError('not_found', 404, 'Campo no encontrado');
    if (!campo.modoLotes) {
      throw new AppError('modo_simple', 409, 'El campo está en modo simple: activá el modo lotes');
    }

    await tx
      .update(lotes)
      .set({ name: RENAMED_DEFAULT, updatedAt: new Date() })
      .where(
        and(eq(lotes.campoId, campoId), eq(lotes.isDefault, true), eq(lotes.name, DEFAULT_NAME)),
      );

    const [row] = await tx
      .insert(lotes)
      .values({
        campoId,
        name: input.name,
        codigo: input.codigo ?? null,
        notas: input.notas ?? null,
        superficieHa: superficie,
        geom: input.geom ?? null,
        punto: input.punto ?? null,
        tipoSuelo: input.tipoSuelo ?? null,
        serieSuelo: input.serieSuelo ?? null,
        aptitud: input.aptitud ?? null,
        isDefault: false,
      })
      .returning({ id: lotes.id });
    return row!.id;
  });
  return getLoteOr404(db, id);
}

export async function updateLote(db: Db, loteId: string, input: UpdateLoteInput): Promise<LoteRow> {
  const set: Partial<typeof lotes.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) set.name = input.name;
  if (input.codigo !== undefined) set.codigo = input.codigo;
  if (input.notas !== undefined) set.notas = input.notas;
  if (input.tipoSuelo !== undefined) set.tipoSuelo = input.tipoSuelo;
  if (input.serieSuelo !== undefined) set.serieSuelo = input.serieSuelo;
  if (input.aptitud !== undefined) set.aptitud = input.aptitud;
  if (input.punto !== undefined) set.punto = input.punto;
  if (input.superficieHa !== undefined) set.superficieHa = input.superficieHa;
  if (input.geom !== undefined) {
    set.geom = input.geom;
    if (input.geom) {
      const calc = await inspectPolygon(db, input.geom);
      // Sin superficie explícita, se recalcula desde el nuevo polígono.
      if (input.superficieHa === undefined) set.superficieHa = calc;
    }
  }
  await db.update(lotes).set(set).where(eq(lotes.id, loteId));
  return getLoteOr404(db, loteId);
}

/** El default no se borra mientras sea el único lote del campo. */
export async function deleteLote(db: Db, lote: LoteRow): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .select({ id: campos.id })
      .from(campos)
      .where(eq(campos.id, lote.campoId))
      .for('update');
    if (lote.isDefault) {
      const [{ n } = { n: 0 }] = await tx
        .select({ n: count() })
        .from(lotes)
        .where(eq(lotes.campoId, lote.campoId));
      if (n <= 1) {
        throw new AppError('lote_default_unico', 409, 'No se puede borrar el único lote del campo');
      }
    }
    await tx.delete(lotes).where(eq(lotes.id, lote.id));
  });
}

// ---- Cultivos ----

function checkFechas(siembra?: string | null, cosecha?: string | null) {
  if (siembra && cosecha && cosecha < siembra) {
    throw new AppError('validation_error', 400, 'La cosecha no puede ser anterior a la siembra');
  }
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}

const duplicado = () =>
  new AppError('cultivo_duplicado', 409, 'Ya existe ese cultivo para el lote en esa campaña');

export function listCultivos(db: DbOrTx, loteId: string): Promise<CultivoRow[]> {
  return db
    .select()
    .from(cultivosCampana)
    .where(eq(cultivosCampana.loteId, loteId))
    .orderBy(sql`${cultivosCampana.campana} DESC`, cultivosCampana.cultivo);
}

export async function getCultivo(db: DbOrTx, loteId: string, cultivoId: string) {
  const [row] = await db
    .select()
    .from(cultivosCampana)
    .where(and(eq(cultivosCampana.id, cultivoId), eq(cultivosCampana.loteId, loteId)));
  if (!row) throw new AppError('not_found', 404, 'Cultivo no encontrado');
  return row;
}

export async function createCultivo(
  db: DbOrTx,
  loteId: string,
  input: CreateCultivoInput,
): Promise<CultivoRow> {
  checkFechas(input.fechaSiembra, input.fechaCosecha);
  try {
    const [row] = await db
      .insert(cultivosCampana)
      .values({
        loteId,
        campana: input.campana,
        cultivo: input.cultivo,
        fechaSiembra: input.fechaSiembra ?? null,
        fechaCosecha: input.fechaCosecha ?? null,
        rindeKgHa: input.rindeKgHa ?? null,
      })
      .returning();
    return row!;
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicado();
    throw err;
  }
}

export async function updateCultivo(
  db: DbOrTx,
  loteId: string,
  cultivoId: string,
  input: UpdateCultivoInput,
): Promise<CultivoRow> {
  const actual = await getCultivo(db, loteId, cultivoId);
  checkFechas(
    input.fechaSiembra === undefined ? actual.fechaSiembra : input.fechaSiembra,
    input.fechaCosecha === undefined ? actual.fechaCosecha : input.fechaCosecha,
  );
  try {
    const [row] = await db
      .update(cultivosCampana)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(cultivosCampana.id, cultivoId))
      .returning();
    return row!;
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicado();
    throw err;
  }
}

export async function deleteCultivo(db: DbOrTx, loteId: string, cultivoId: string) {
  await getCultivo(db, loteId, cultivoId);
  await db.delete(cultivosCampana).where(eq(cultivosCampana.id, cultivoId));
}
