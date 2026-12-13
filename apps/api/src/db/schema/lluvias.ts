import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { geographyPoint } from '../types/geography';
import { createdAt, NIL_UUID, pk, updatedAt } from './_common';
import { campos } from './campos';
import { users } from './identity';

export const periodoTipoEnum = pgEnum('periodo_tipo', ['mes', 'campana', 'anio']);

export const pluviometros = pgTable(
  'pluviometros',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    location: geographyPoint('location'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('pluviometros_campo_idx').on(t.campoId)],
);

export const lluvias = pgTable(
  'lluvias',
  {
    /** Lo genera el cliente (idempotencia offline). */
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    pluviometroId: uuid('pluviometro_id').references(() => pluviometros.id),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    mm: numeric('mm', { precision: 5, scale: 1, mode: 'number' }).notNull(),
    nota: text('nota'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('lluvias_campo_fecha_idx').on(t.campoId, t.fecha),
    uniqueIndex('lluvias_unq').on(
      t.campoId,
      sql`COALESCE(${t.pluviometroId}, ${NIL_UUID})`,
      t.fecha,
    ),
    check('lluvias_mm_range', sql`${t.mm} >= 0 AND ${t.mm} <= 500`),
  ],
);

export const lluviaAcumulados = pgTable(
  'lluvia_acumulados',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    pluviometroId: uuid('pluviometro_id').references(() => pluviometros.id, {
      onDelete: 'cascade',
    }),
    periodoTipo: periodoTipoEnum('periodo_tipo').notNull(),
    /** '2026-03' (mes), '2025/26' (campaña) o '2026' (año). */
    periodo: text('periodo').notNull(),
    mmTotal: numeric('mm_total', { precision: 9, scale: 1, mode: 'number' }).notNull(),
    diasConLluvia: integer('dias_con_lluvia').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('lluvia_acum_unq').on(
      t.campoId,
      sql`COALESCE(${t.pluviometroId}, ${NIL_UUID})`,
      t.periodoTipo,
      t.periodo,
    ),
  ],
);
