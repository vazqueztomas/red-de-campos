import { date, index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_common';
import { lotes } from './agro';
import { campos } from './campos';
import { users } from './identity';

/** Calendario de labores por lote (cuaderno de campo). `tipo` y `estado` son texto: se validan con Zod. */
export const labores = pgTable(
  'labores',
  {
    /** Lo genera el cliente (idempotencia offline). */
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    loteId: uuid('lote_id')
      .notNull()
      .references(() => lotes.id, { onDelete: 'cascade' }),
    campana: text('campana').notNull(),
    tipo: text('tipo').notNull(),
    estado: text('estado').notNull().default('planificada'),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    fechaFin: date('fecha_fin', { mode: 'string' }),
    cultivo: text('cultivo'),
    nota: text('nota').notNull().default(''),
    detalle: jsonb('detalle').$type<Record<string, string | number>>().notNull().default({}),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('labores_campo_fecha_idx').on(t.campoId, t.fecha),
    index('labores_lote_campana_idx').on(t.loteId, t.campana),
  ],
);
