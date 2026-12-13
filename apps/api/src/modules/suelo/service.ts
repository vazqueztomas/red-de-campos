import type { AnalisisInput, AnalisisQuery, UpdateAnalisisInput } from '@campos/shared/suelo';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { analisisSuelo, lotes } from '../../db/schema';
import { AppError } from '../../http/errors';
import { assertKeyBelongsToCampo, type Storage } from '../storage';

export type AnalisisRow = typeof analisisSuelo.$inferSelect;

const PDF_TTL_SEC = 600;

/** `campos/<campoId>/analisis_pdf/<uuid>.pdf`: pertenece al campo y es del kind correcto. */
export function assertPdfKey(key: string, campoId: string): void {
  assertKeyBelongsToCampo(key, campoId);
  if (key.split('/')[2] !== 'analisis_pdf') {
    throw new AppError('invalid_key', 400, 'La clave no corresponde a un PDF de análisis');
  }
}

async function assertLote(db: DbOrTx, campoId: string, loteId: string) {
  const [l] = await db
    .select({ id: lotes.id })
    .from(lotes)
    .where(and(eq(lotes.id, loteId), eq(lotes.campoId, campoId)));
  if (!l) throw new AppError('invalid_lote', 400, 'El lote no pertenece al campo');
}

export async function getAnalisisOr404(
  db: DbOrTx,
  campoId: string,
  id: string,
): Promise<AnalisisRow> {
  const [row] = await db
    .select()
    .from(analisisSuelo)
    .where(and(eq(analisisSuelo.id, id), eq(analisisSuelo.campoId, campoId)));
  if (!row) throw new AppError('not_found', 404, 'Análisis no encontrado');
  return row;
}

export async function createAnalisis(
  db: Db,
  userId: string,
  campoId: string,
  input: AnalisisInput,
): Promise<AnalisisRow> {
  await assertLote(db, campoId, input.loteId);
  if (input.pdfKey) assertPdfKey(input.pdfKey, campoId);
  const [row] = await db
    .insert(analisisSuelo)
    .values({
      campoId,
      loteId: input.loteId,
      fecha: input.fecha,
      profundidadDesdeCm: input.profundidadDesdeCm ?? null,
      profundidadHastaCm: input.profundidadHastaCm ?? null,
      laboratorio: input.laboratorio ?? null,
      ph: input.ph ?? null,
      moPct: input.moPct ?? null,
      pPpm: input.pPpm ?? null,
      nNitratosPpm: input.nNitratosPpm ?? null,
      otros: input.otros ?? {},
      pdfKey: input.pdfKey ?? null,
      createdBy: userId,
    })
    .returning();
  return row!;
}

export async function updateAnalisis(
  db: Db,
  campoId: string,
  id: string,
  input: UpdateAnalisisInput,
): Promise<{ row: AnalisisRow; oldPdfKey: string | null }> {
  const current = await getAnalisisOr404(db, campoId, id);
  if (input.loteId) await assertLote(db, campoId, input.loteId);
  if (input.pdfKey) assertPdfKey(input.pdfKey, campoId);

  const desde = input.profundidadDesdeCm ?? current.profundidadDesdeCm;
  const hasta = input.profundidadHastaCm ?? current.profundidadHastaCm;
  if (desde != null && hasta != null && desde >= hasta) {
    throw new AppError('validation_error', 400, 'La profundidad desde debe ser menor que hasta');
  }

  const set: Partial<typeof analisisSuelo.$inferInsert> = {};
  for (const k of [
    'loteId',
    'fecha',
    'profundidadDesdeCm',
    'profundidadHastaCm',
    'laboratorio',
    'ph',
    'moPct',
    'pPpm',
    'nNitratosPpm',
    'pdfKey',
  ] as const) {
    if (input[k] !== undefined) (set as Record<string, unknown>)[k] = input[k];
  }
  if (input.otros !== undefined) set.otros = input.otros;

  const [row] = await db
    .update(analisisSuelo)
    .set(set)
    .where(and(eq(analisisSuelo.id, id), eq(analisisSuelo.campoId, campoId)))
    .returning();
  const replaced = input.pdfKey !== undefined && input.pdfKey !== current.pdfKey;
  return { row: row!, oldPdfKey: replaced ? current.pdfKey : null };
}

export async function deleteAnalisis(db: Db, campoId: string, id: string): Promise<AnalisisRow> {
  const [row] = await db
    .delete(analisisSuelo)
    .where(and(eq(analisisSuelo.id, id), eq(analisisSuelo.campoId, campoId)))
    .returning();
  if (!row) throw new AppError('not_found', 404, 'Análisis no encontrado');
  return row;
}

/** Análisis del campo, por fecha descendente. */
export function listAnalisis(db: DbOrTx, campoId: string, q: AnalisisQuery = {}) {
  return db
    .select()
    .from(analisisSuelo)
    .where(
      and(
        eq(analisisSuelo.campoId, campoId),
        q.loteId ? eq(analisisSuelo.loteId, q.loteId) : undefined,
        q.desde ? gte(analisisSuelo.fecha, q.desde) : undefined,
        q.hasta ? lte(analisisSuelo.fecha, q.hasta) : undefined,
      ),
    )
    .orderBy(desc(analisisSuelo.fecha), desc(analisisSuelo.createdAt));
}

/**
 * El análisis más reciente de cada lote del campo (para la ficha completa, 5.9). Devuelve filas
 * crudas: pasarlas por `serializeAnalisis` para firmar el PDF. El llamador ya autorizó el acceso.
 */
export async function getUltimoAnalisisPorLote(
  db: DbOrTx,
  campoId: string,
): Promise<AnalisisRow[]> {
  const rows = await db
    .selectDistinctOn([analisisSuelo.loteId])
    .from(analisisSuelo)
    .where(eq(analisisSuelo.campoId, campoId))
    .orderBy(
      analisisSuelo.loteId,
      desc(analisisSuelo.fecha),
      desc(analisisSuelo.createdAt),
      desc(analisisSuelo.id),
    );
  return rows;
}

/** Serializa para la API: fechas ISO y `pdfUrl` firmada (GET, 10 min). */
export async function serializeAnalisis(storage: Storage, row: AnalisisRow) {
  return {
    ...row,
    pdfUrl: row.pdfKey
      ? await storage.getSignedUrl(row.pdfKey, { method: 'GET', expiresInSec: PDF_TTL_SEC })
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
