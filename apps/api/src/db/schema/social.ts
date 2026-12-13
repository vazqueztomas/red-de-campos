import { date, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_common';
import { lotes } from './agro';
import { campos } from './campos';
import { users } from './identity';

export const novedades = pgTable(
  'novedades',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    loteId: uuid('lote_id').references(() => lotes.id, { onDelete: 'set null' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    texto: text('texto').notNull(),
    fotoKeys: text('foto_keys').array().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('novedades_campo_fecha_idx').on(t.campoId, t.fecha.desc(), t.id.desc())],
);

export const reporteTipoEnum = pgEnum('reporte_tipo', ['es_mio', 'falso', 'duplicado', 'otro']);
export const reporteStatusEnum = pgEnum('reporte_status', ['abierto', 'resuelto', 'descartado']);

export const reportes = pgTable(
  'reportes',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => users.id),
    tipo: reporteTipoEnum('tipo').notNull(),
    detalle: text('detalle'),
    status: reporteStatusEnum('status').notNull().default('abierto'),
    resolvedBy: uuid('resolved_by').references(() => users.id),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    /** Nota del admin al resolver/descartar. */
    nota: text('nota'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('reportes_status_idx').on(t.status, t.createdAt),
    index('reportes_campo_idx').on(t.campoId),
  ],
);
