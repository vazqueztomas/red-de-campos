import { date, index, numeric, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_common';
import { lotes } from './agro';
import { campos } from './campos';
import { users } from './identity';

/** Insumos del campo (gasoil, semillas, químicos…). `categoria` es texto: se valida con Zod. */
export const stockInsumos = pgTable(
  'stock_insumos',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    nombre: text('nombre').notNull(),
    categoria: text('categoria').notNull().default('otro'),
    unidad: text('unidad').notNull(),
    /** Aviso de stock bajo: saldo menor o igual a este valor. */
    minimo: numeric('minimo', { precision: 14, scale: 3 }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('stock_insumos_campo_idx').on(t.campoId)],
);

/** Entradas y salidas. El saldo es la suma (entradas - salidas); no se guarda. */
export const stockMovimientos = pgTable(
  'stock_movimientos',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    insumoId: uuid('insumo_id')
      .notNull()
      .references(() => stockInsumos.id, { onDelete: 'cascade' }),
    /** `entrada` | `salida`. */
    tipo: text('tipo').notNull(),
    cantidad: numeric('cantidad', { precision: 14, scale: 3 }).notNull(),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    loteId: uuid('lote_id').references(() => lotes.id, { onDelete: 'set null' }),
    nota: text('nota').notNull().default(''),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('stock_mov_insumo_fecha_idx').on(t.insumoId, t.fecha),
    index('stock_mov_campo_idx').on(t.campoId),
  ],
);
