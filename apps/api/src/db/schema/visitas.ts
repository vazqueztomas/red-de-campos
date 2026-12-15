import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { geographyPoint } from '../types/geography';
import { createdAt, pk, updatedAt } from './_common';
import { lotes } from './agro';
import { campos } from './campos';
import { users } from './identity';

export const visitaEstadoEnum = pgEnum('visita_estado', ['activa', 'oculta']);

/** Bitácora de visitas a un lote (o al campo entero). Registro de trabajo del profesional. */
export const visitas = pgTable(
  'visitas',
  {
    /** Lo genera el cliente (idempotencia offline). */
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    loteId: uuid('lote_id').references(() => lotes.id, { onDelete: 'set null' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    /** Hora real de la visita en el celular. */
    visitadaAt: timestamp('visitada_at', { withTimezone: true }).notNull(),
    nota: text('nota').notNull().default(''),
    ubicacion: geographyPoint('ubicacion'),
    precisionM: integer('precision_m'),
    fotoKeys: text('foto_keys').array().notNull().default([]),
    estado: visitaEstadoEnum('estado').notNull().default('activa'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('visitas_campo_visitada_idx').on(t.campoId, t.visitadaAt.desc(), t.id.desc()),
    index('visitas_author_visitada_idx').on(t.authorId, t.visitadaAt.desc()),
  ],
);
