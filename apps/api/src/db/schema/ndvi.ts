import {
  date,
  index,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt } from './_common';
import { lotes } from './agro';

/**
 * Índice verde (NDVI) de un lote por día de imagen Sentinel-2. `ndvi` es null cuando la imagen
 * existe pero el lote estaba tapado (nubes, sombras): se guarda igual para no volver a procesarla.
 */
export const loteNdvi = pgTable(
  'lote_ndvi',
  {
    loteId: uuid('lote_id')
      .notNull()
      .references(() => lotes.id, { onDelete: 'cascade' }),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    ndvi: numeric('ndvi', { precision: 5, scale: 4, mode: 'number' }),
    validoPct: numeric('valido_pct', { precision: 5, scale: 2, mode: 'number' }).notNull(),
    /** Id de la escena en el catálogo STAC (`S2B_20HMH_..._L2A`). */
    escena: text('escena').notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.loteId, t.fecha] }), index('lote_ndvi_lote_idx').on(t.loteId)],
);

/** Cuándo se buscó imágenes para un lote y con qué contorno (si cambia, se descarta la serie). */
export const loteNdviEstado = pgTable('lote_ndvi_estado', {
  loteId: uuid('lote_id')
    .primaryKey()
    .references(() => lotes.id, { onDelete: 'cascade' }),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull(),
  geomHash: text('geom_hash').notNull(),
});
