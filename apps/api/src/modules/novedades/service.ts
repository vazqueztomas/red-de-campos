import {
  MAX_NOVEDAD_FOTOS,
  type Novedad,
  type NovedadInput,
  type NovedadPatch,
} from '@campos/shared/novedades';
import { and, desc, eq, getTableColumns, lt, or } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { lotes, novedades, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { assertKeyBelongsToCampo, type Storage } from '../storage';

const READ_TTL_SEC = 600;

const cols = { ...getTableColumns(novedades), authorNombre: users.nombre };
type Row = {
  id: string;
  campoId: string;
  loteId: string | null;
  authorId: string;
  authorNombre: string;
  fecha: string;
  texto: string;
  fotoKeys: string[];
  createdAt: Date;
  updatedAt: Date;
};

/** Serializa con URLs de lectura firmadas (vencen a los 10 minutos). */
export async function serializeNovedad(storage: Storage, r: Row): Promise<Novedad> {
  const fotos = await Promise.all(
    r.fotoKeys.map(async (key) => ({
      key,
      url: await storage.getSignedUrl(key, { method: 'GET', expiresInSec: READ_TTL_SEC }),
    })),
  );
  return {
    id: r.id,
    campoId: r.campoId,
    loteId: r.loteId,
    authorId: r.authorId,
    authorNombre: r.authorNombre,
    fecha: r.fecha,
    texto: r.texto,
    fotos,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

const base = (db: DbOrTx) =>
  db.select(cols).from(novedades).innerJoin(users, eq(users.id, novedades.authorId));

function encodeCursor(fecha: string, id: string): string {
  return Buffer.from(JSON.stringify([fecha, id])).toString('base64url');
}

function decodeCursor(cursor: string): { fecha: string; id: string } {
  try {
    const [fecha, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      typeof fecha === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
      typeof id === 'string' &&
      /^[0-9a-f-]{36}$/i.test(id)
    ) {
      return { fecha, id };
    }
  } catch {
    // cae al error de abajo
  }
  throw new AppError('invalid_cursor', 400, 'Cursor inválido');
}

function assertFotos(campoId: string, keys: string[]) {
  if (keys.length > MAX_NOVEDAD_FOTOS) {
    throw new AppError('too_many_fotos', 400, `Máximo ${MAX_NOVEDAD_FOTOS} fotos`);
  }
  for (const key of keys) {
    assertKeyBelongsToCampo(key, campoId);
    if (!key.startsWith(`campos/${campoId}/novedad_foto/`)) {
      throw new AppError('invalid_key', 400, 'La clave no es una foto de novedad');
    }
  }
}

async function assertLote(db: DbOrTx, campoId: string, loteId: string | null | undefined) {
  if (!loteId) return;
  const [l] = await db
    .select({ id: lotes.id })
    .from(lotes)
    .where(and(eq(lotes.id, loteId), eq(lotes.campoId, campoId)));
  if (!l) throw new AppError('invalid_lote', 400, 'El lote no pertenece al campo');
}

export async function getNovedadRow(db: DbOrTx, id: string): Promise<Row> {
  const [row] = await base(db).where(eq(novedades.id, id));
  if (!row) throw new AppError('not_found', 404, 'Novedad no encontrada');
  return row;
}

export async function createNovedad(
  db: Db,
  storage: Storage,
  userId: string,
  campoId: string,
  input: NovedadInput,
): Promise<Novedad> {
  assertFotos(campoId, input.fotoKeys);
  await assertLote(db, campoId, input.loteId);
  const [ins] = await db
    .insert(novedades)
    .values({
      campoId,
      authorId: userId,
      loteId: input.loteId ?? null,
      fecha: input.fecha,
      texto: input.texto,
      fotoKeys: input.fotoKeys,
    })
    .returning({ id: novedades.id });
  return serializeNovedad(storage, await getNovedadRow(db, ins!.id));
}

export async function updateNovedad(
  db: Db,
  storage: Storage,
  existing: Row,
  patch: NovedadPatch,
): Promise<Novedad> {
  if (patch.fotoKeys) assertFotos(existing.campoId, patch.fotoKeys);
  if (patch.loteId) await assertLote(db, existing.campoId, patch.loteId);
  await db
    .update(novedades)
    .set({
      ...(patch.fecha !== undefined ? { fecha: patch.fecha } : {}),
      ...(patch.texto !== undefined ? { texto: patch.texto } : {}),
      ...(patch.loteId !== undefined ? { loteId: patch.loteId } : {}),
      ...(patch.fotoKeys !== undefined ? { fotoKeys: patch.fotoKeys } : {}),
    })
    .where(eq(novedades.id, existing.id));
  if (patch.fotoKeys) {
    const kept = new Set(patch.fotoKeys);
    await removeFiles(
      storage,
      existing.fotoKeys.filter((k) => !kept.has(k)),
    );
  }
  return serializeNovedad(storage, await getNovedadRow(db, existing.id));
}

export async function deleteNovedad(db: Db, storage: Storage, existing: Row): Promise<void> {
  await db.delete(novedades).where(eq(novedades.id, existing.id));
  await removeFiles(storage, existing.fotoKeys);
}

/** Limpieza best-effort: un archivo huérfano no debe romper la operación. */
async function removeFiles(storage: Storage, keys: string[]) {
  await Promise.allSettled(keys.map((k) => storage.deleteObject(k)));
}

/** Página por cursor: fecha descendente, id descendente como desempate. */
export async function listNovedades(
  db: DbOrTx,
  storage: Storage,
  campoId: string,
  q: { cursor?: string; limit: number },
) {
  const c = q.cursor ? decodeCursor(q.cursor) : null;
  const rows = await base(db)
    .where(
      and(
        eq(novedades.campoId, campoId),
        c
          ? or(
              lt(novedades.fecha, c.fecha),
              and(eq(novedades.fecha, c.fecha), lt(novedades.id, c.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(novedades.fecha), desc(novedades.id))
    .limit(q.limit + 1);
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    novedades: await Promise.all(page.map((r) => serializeNovedad(storage, r))),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.fecha, last.id) : null,
  };
}

/** Las últimas `n` novedades del campo (para la ficha completa, 5.9). */
export async function getUltimasNovedades(
  db: DbOrTx,
  storage: Storage,
  campoId: string,
  n: number,
): Promise<Novedad[]> {
  const rows = await base(db)
    .where(eq(novedades.campoId, campoId))
    .orderBy(desc(novedades.fecha), desc(novedades.id))
    .limit(n);
  return Promise.all(rows.map((r) => serializeNovedad(storage, r)));
}
