import type {
  Insumo,
  InsumoInput,
  Movimiento,
  MovimientoInput,
  StockResponse,
} from '@campos/shared/stock';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { lotes, stockInsumos, stockMovimientos } from '../../db/schema';
import { AppError } from '../../http/errors';

const MOVIMIENTOS_MAX = 100;

/** Saldo de un insumo: entradas menos salidas (numeric → número). */
async function saldoDe(db: DbOrTx, insumoId: string, excluir?: string): Promise<number> {
  const [r] = await db
    .select({
      saldo: sql<string>`coalesce(sum(case when ${stockMovimientos.tipo} = 'entrada' then ${stockMovimientos.cantidad} else -${stockMovimientos.cantidad} end), 0)`,
    })
    .from(stockMovimientos)
    .where(
      and(
        eq(stockMovimientos.insumoId, insumoId),
        excluir ? sql`${stockMovimientos.id} <> ${excluir}` : undefined,
      ),
    );
  return Number(r?.saldo ?? 0);
}

async function getInsumo(db: DbOrTx, campoId: string, insumoId: string) {
  const [row] = await db
    .select()
    .from(stockInsumos)
    .where(and(eq(stockInsumos.id, insumoId), eq(stockInsumos.campoId, campoId)));
  return row;
}

export async function upsertInsumo(
  db: DbOrTx,
  p: { userId: string; campoId: string; insumoId: string; input: InsumoInput },
): Promise<{ created: boolean }> {
  const { campoId, insumoId, input } = p;
  const [otro] = await db.select().from(stockInsumos).where(eq(stockInsumos.id, insumoId));
  if (otro && otro.campoId !== campoId) throw new AppError('not_found', 404, 'No existe');
  const values = {
    nombre: input.nombre,
    categoria: input.categoria,
    unidad: input.unidad,
    minimo: input.minimo == null ? null : String(input.minimo),
  };
  if (otro) {
    await db.update(stockInsumos).set(values).where(eq(stockInsumos.id, insumoId));
    return { created: false };
  }
  await db.insert(stockInsumos).values({ id: insumoId, campoId, createdBy: p.userId, ...values });
  return { created: true };
}

export async function deleteInsumo(db: DbOrTx, campoId: string, insumoId: string): Promise<void> {
  await db
    .delete(stockInsumos)
    .where(and(eq(stockInsumos.id, insumoId), eq(stockInsumos.campoId, campoId)));
}

/** Registra o corrige un movimiento. Idempotente por UUID; una salida no puede dejar saldo negativo. */
export async function upsertMovimiento(
  db: DbOrTx,
  p: { userId: string; campoId: string; movId: string; input: MovimientoInput },
): Promise<{ created: boolean; saldo: number }> {
  const { campoId, movId, input } = p;
  const insumo = await getInsumo(db, campoId, input.insumoId);
  if (!insumo) throw new AppError('invalid_insumo', 400, 'El insumo no pertenece al campo');
  if (input.loteId) {
    const [lote] = await db
      .select({ id: lotes.id })
      .from(lotes)
      .where(and(eq(lotes.id, input.loteId), eq(lotes.campoId, campoId)));
    if (!lote) throw new AppError('invalid_lote', 400, 'El lote no pertenece al campo');
  }
  const [existing] = await db.select().from(stockMovimientos).where(eq(stockMovimientos.id, movId));
  if (existing && (existing.campoId !== campoId || existing.insumoId !== input.insumoId)) {
    throw new AppError('not_found', 404, 'No existe');
  }
  const base = await saldoDe(db, input.insumoId, existing?.id);
  const saldo = base + (input.tipo === 'entrada' ? input.cantidad : -input.cantidad);
  if (saldo < 0) {
    throw new AppError('stock_insuficiente', 409, 'La salida es mayor que el saldo disponible');
  }
  const values = {
    tipo: input.tipo,
    cantidad: String(input.cantidad),
    fecha: input.fecha,
    loteId: input.loteId ?? null,
    nota: input.nota,
  };
  if (existing) {
    await db.update(stockMovimientos).set(values).where(eq(stockMovimientos.id, movId));
    return { created: false, saldo };
  }
  await db
    .insert(stockMovimientos)
    .values({ id: movId, campoId, insumoId: input.insumoId, createdBy: p.userId, ...values });
  return { created: true, saldo };
}

/** Borrar una entrada no puede dejar el saldo en negativo. */
export async function deleteMovimiento(db: DbOrTx, campoId: string, movId: string): Promise<void> {
  const [mov] = await db
    .select()
    .from(stockMovimientos)
    .where(and(eq(stockMovimientos.id, movId), eq(stockMovimientos.campoId, campoId)));
  if (!mov) return;
  if (mov.tipo === 'entrada' && (await saldoDe(db, mov.insumoId, mov.id)) < 0) {
    throw new AppError('stock_insuficiente', 409, 'Hay salidas que dependen de esta entrada');
  }
  await db.delete(stockMovimientos).where(eq(stockMovimientos.id, movId));
}

export async function getStock(db: DbOrTx, campoId: string): Promise<StockResponse> {
  const rows = await db
    .select({
      i: stockInsumos,
      saldo: sql<string>`coalesce(sum(case when ${stockMovimientos.tipo} = 'entrada' then ${stockMovimientos.cantidad} when ${stockMovimientos.tipo} = 'salida' then -${stockMovimientos.cantidad} end), 0)`,
      ultimo: sql<string | null>`max(${stockMovimientos.fecha})`,
    })
    .from(stockInsumos)
    .leftJoin(stockMovimientos, eq(stockMovimientos.insumoId, stockInsumos.id))
    .where(eq(stockInsumos.campoId, campoId))
    .groupBy(stockInsumos.id)
    .orderBy(stockInsumos.nombre);
  const insumos: Insumo[] = rows.map(({ i, saldo, ultimo }) => {
    const s = Number(saldo);
    const minimo = i.minimo == null ? null : Number(i.minimo);
    return {
      id: i.id,
      nombre: i.nombre,
      categoria: i.categoria as Insumo['categoria'],
      unidad: i.unidad,
      minimo,
      saldo: s,
      bajo: minimo != null && s <= minimo,
      ultimoMovimiento: ultimo,
    };
  });
  const movs = await db
    .select({
      m: stockMovimientos,
      nombre: stockInsumos.nombre,
      unidad: stockInsumos.unidad,
      lote: lotes.name,
    })
    .from(stockMovimientos)
    .innerJoin(stockInsumos, eq(stockInsumos.id, stockMovimientos.insumoId))
    .leftJoin(lotes, eq(lotes.id, stockMovimientos.loteId))
    .where(eq(stockMovimientos.campoId, campoId))
    .orderBy(desc(stockMovimientos.fecha), desc(stockMovimientos.createdAt))
    .limit(MOVIMIENTOS_MAX);
  const movimientos: Movimiento[] = movs.map(({ m, nombre, unidad, lote }) => ({
    id: m.id,
    insumoId: m.insumoId,
    insumoNombre: nombre,
    unidad,
    tipo: m.tipo as Movimiento['tipo'],
    cantidad: Number(m.cantidad),
    fecha: m.fecha,
    loteId: m.loteId,
    loteNombre: lote,
    nota: m.nota,
  }));
  return { insumos, movimientos };
}
