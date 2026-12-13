import type { LluviaInput, LluviasQuery, PluviometroInput } from '@campos/shared/lluvias';
import { and, asc, desc, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { lluvias, pluviometros } from '../../db/schema';
import { type GeoPoint, geoJson, makePoint } from '../../db/types/geography';
import { AppError } from '../../http/errors';
import { getCampaignStartMonth, recalcularAcumulados } from './acumulados';

export type LluviaRow = typeof lluvias.$inferSelect;

export interface PluviometroOut {
  id: string;
  campoId: string;
  name: string;
  location: { lat: number; lng: number } | null;
  createdAt: Date;
  updatedAt: Date;
}

const lluviaCols = {
  id: lluvias.id,
  campoId: lluvias.campoId,
  pluviometroId: lluvias.pluviometroId,
  fecha: lluvias.fecha,
  mm: lluvias.mm,
  nota: lluvias.nota,
  createdBy: lluvias.createdBy,
  createdAt: lluvias.createdAt,
  updatedAt: lluvias.updatedAt,
};

/** Serializa los recálculos y chequeos de duplicados de un campo (evita carreras entre PUTs). */
async function lockCampo(tx: DbOrTx, campoId: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${campoId}))`);
}

const nilIfNull = (col: typeof lluvias.pluviometroId, id: string | null) =>
  id ? eq(col, id) : isNull(col);

async function assertPluviometro(db: DbOrTx, campoId: string, id: string | null | undefined) {
  if (!id) return;
  const [p] = await db
    .select({ id: pluviometros.id })
    .from(pluviometros)
    .where(and(eq(pluviometros.id, id), eq(pluviometros.campoId, campoId)));
  if (!p) throw new AppError('invalid_pluviometro', 400, 'El pluviómetro no pertenece al campo');
}

const duplicada = () =>
  new AppError('lluvia_duplicada_fecha', 409, 'Ya hay una lluvia cargada para esa fecha');

/**
 * Upsert idempotente por id (lo genera el cliente). Todo en una transacción: fila + recálculo de
 * los períodos tocados (fecha/pluviómetro viejos y nuevos).
 */
export async function upsertLluvia(
  db: Db,
  userId: string,
  campoId: string,
  lluviaId: string,
  input: LluviaInput,
): Promise<{ lluvia: LluviaRow; created: boolean }> {
  const pluviometroId = input.pluviometroId ?? null;
  return db.transaction(async (tx) => {
    await lockCampo(tx, campoId);
    await assertPluviometro(tx, campoId, pluviometroId);

    const [existing] = await tx.select().from(lluvias).where(eq(lluvias.id, lluviaId));
    if (existing && existing.campoId !== campoId) {
      throw new AppError('lluvia_id_en_uso', 409, 'El id ya pertenece a otra lluvia');
    }

    const [clash] = await tx
      .select({ id: lluvias.id })
      .from(lluvias)
      .where(
        and(
          eq(lluvias.campoId, campoId),
          nilIfNull(lluvias.pluviometroId, pluviometroId),
          eq(lluvias.fecha, input.fecha),
          ne(lluvias.id, lluviaId),
        ),
      );
    if (clash) throw duplicada();

    const values = {
      campoId,
      pluviometroId,
      fecha: input.fecha,
      mm: input.mm,
      nota: input.nota ?? null,
    };
    const [row] = existing
      ? await tx.update(lluvias).set(values).where(eq(lluvias.id, lluviaId)).returning()
      : await tx
          .insert(lluvias)
          .values({ id: lluviaId, ...values, createdBy: userId })
          .returning();

    const sm = await getCampaignStartMonth(tx, campoId);
    if (existing && existing.pluviometroId !== pluviometroId) {
      await recalcularAcumulados(tx, campoId, existing.pluviometroId, [existing.fecha], sm);
      await recalcularAcumulados(tx, campoId, pluviometroId, [input.fecha], sm);
    } else {
      await recalcularAcumulados(tx, campoId, pluviometroId, [existing?.fecha, input.fecha], sm);
    }
    return { lluvia: row!, created: !existing };
  });
}

export async function deleteLluvia(db: Db, campoId: string, lluviaId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockCampo(tx, campoId);
    const [row] = await tx
      .delete(lluvias)
      .where(and(eq(lluvias.id, lluviaId), eq(lluvias.campoId, campoId)))
      .returning();
    if (!row) throw new AppError('not_found', 404, 'Lluvia no encontrada');
    await recalcularAcumulados(tx, campoId, row.pluviometroId, [row.fecha]);
  });
}

/** Lluvias del campo (todas las de los pluviómetros), por fecha descendente. */
export async function listLluvias(db: DbOrTx, campoId: string, q: LluviasQuery = {}) {
  return db
    .select(lluviaCols)
    .from(lluvias)
    .where(
      and(
        eq(lluvias.campoId, campoId),
        q.desde ? gte(lluvias.fecha, q.desde) : undefined,
        q.hasta ? lte(lluvias.fecha, q.hasta) : undefined,
        q.pluviometro
          ? nilIfNull(lluvias.pluviometroId, q.pluviometro === 'campo' ? null : q.pluviometro)
          : undefined,
      ),
    )
    .orderBy(desc(lluvias.fecha), desc(lluvias.createdAt));
}

/** Las últimas `n` lluvias del campo (para la ficha completa, 5.9). */
export async function getUltimasLluvias(db: DbOrTx, campoId: string, n: number) {
  return db
    .select(lluviaCols)
    .from(lluvias)
    .where(eq(lluvias.campoId, campoId))
    .orderBy(desc(lluvias.fecha), desc(lluvias.createdAt))
    .limit(n);
}

// --- Pluviómetros -------------------------------------------------------------------------

const pluvioCols = {
  id: pluviometros.id,
  campoId: pluviometros.campoId,
  name: pluviometros.name,
  location: geoJson<GeoPoint>(pluviometros.location),
  createdAt: pluviometros.createdAt,
  updatedAt: pluviometros.updatedAt,
};

function toPluviometro(r: {
  id: string;
  campoId: string;
  name: string;
  location: GeoPoint | null;
  createdAt: Date;
  updatedAt: Date;
}): PluviometroOut {
  return {
    ...r,
    location: r.location
      ? { lat: r.location.coordinates[1], lng: r.location.coordinates[0] }
      : null,
  };
}

export async function listPluviometros(db: DbOrTx, campoId: string): Promise<PluviometroOut[]> {
  const rows = await db
    .select(pluvioCols)
    .from(pluviometros)
    .where(eq(pluviometros.campoId, campoId))
    .orderBy(asc(pluviometros.createdAt), asc(pluviometros.id));
  return rows.map(toPluviometro);
}

async function getPluviometro(db: DbOrTx, campoId: string, id: string): Promise<PluviometroOut> {
  const [row] = await db
    .select(pluvioCols)
    .from(pluviometros)
    .where(and(eq(pluviometros.id, id), eq(pluviometros.campoId, campoId)));
  if (!row) throw new AppError('not_found', 404, 'Pluviómetro no encontrado');
  return toPluviometro(row);
}

const loc = (l: PluviometroInput['location']) => (l ? makePoint(l.lng, l.lat) : null);

export async function createPluviometro(
  db: Db,
  campoId: string,
  input: PluviometroInput,
): Promise<PluviometroOut> {
  const [row] = await db
    .insert(pluviometros)
    .values({
      campoId,
      name: input.name,
      location: loc(input.location) as unknown as GeoPoint | null,
    })
    .returning({ id: pluviometros.id });
  return getPluviometro(db, campoId, row!.id);
}

export async function updatePluviometro(
  db: Db,
  campoId: string,
  id: string,
  input: PluviometroInput,
): Promise<PluviometroOut> {
  await getPluviometro(db, campoId, id);
  await db
    .update(pluviometros)
    .set({ name: input.name, location: loc(input.location) as unknown as GeoPoint | null })
    .where(and(eq(pluviometros.id, id), eq(pluviometros.campoId, campoId)));
  return getPluviometro(db, campoId, id);
}

/**
 * Borra un pluviómetro. Con lluvias → 409 `pluviometro_con_lluvias`, salvo `moverA` (otro
 * pluviómetro del campo o `campo`). Al mover: si el destino ya tiene una lluvia en alguna de las
 * mismas fechas → 409 `lluvia_duplicada_fecha` sin mover nada; si no, se mueven y se recalculan
 * los acumulados del destino (los del origen se borran en cascada junto con el pluviómetro).
 */
export async function deletePluviometro(
  db: Db,
  campoId: string,
  id: string,
  moverA?: string,
): Promise<{ movidas: number }> {
  return db.transaction(async (tx) => {
    await lockCampo(tx, campoId);
    await getPluviometro(tx, campoId, id);

    const propias = await tx
      .select({ id: lluvias.id, fecha: lluvias.fecha })
      .from(lluvias)
      .where(eq(lluvias.pluviometroId, id));

    let movidas = 0;
    if (propias.length > 0) {
      if (!moverA) {
        throw new AppError(
          'pluviometro_con_lluvias',
          409,
          'El pluviómetro tiene lluvias: indicá moverA para moverlas',
        );
      }
      const destino = moverA === 'campo' ? null : moverA;
      if (destino === id) {
        throw new AppError('invalid_destino', 400, 'El destino no puede ser el mismo pluviómetro');
      }
      if (destino) {
        const [p] = await tx
          .select({ id: pluviometros.id })
          .from(pluviometros)
          .where(and(eq(pluviometros.id, destino), eq(pluviometros.campoId, campoId)));
        if (!p) throw new AppError('invalid_destino', 400, 'El pluviómetro destino no existe');
      }

      const [clash] = await tx
        .select({ id: lluvias.id })
        .from(lluvias)
        .where(
          and(
            eq(lluvias.campoId, campoId),
            nilIfNull(lluvias.pluviometroId, destino),
            sql`${lluvias.fecha} IN (SELECT l.fecha FROM lluvias l WHERE l.pluviometro_id = ${id})`,
          ),
        )
        .limit(1);
      if (clash) throw duplicada();

      await tx.update(lluvias).set({ pluviometroId: destino }).where(eq(lluvias.pluviometroId, id));
      movidas = propias.length;
      await recalcularAcumulados(
        tx,
        campoId,
        destino,
        propias.map((p) => p.fecha),
      );
    }

    await tx.delete(pluviometros).where(eq(pluviometros.id, id));
    return { movidas };
  });
}
