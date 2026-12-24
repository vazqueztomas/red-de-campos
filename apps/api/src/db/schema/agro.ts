import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { geographyPoint, geographyPolygon } from '../types/geography';
import { createdAt, pk, updatedAt } from './_common';
import { campos } from './campos';
import { users } from './identity';

export const aptitudEnum = pgEnum('aptitud', ['agricola', 'ganadero', 'mixto']);

export const lotes = pgTable(
  'lotes',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Número o código propio del lote ("3", "A-12"); opcional, para ordenar y buscar. */
    codigo: text('codigo'),
    /** Notas libres de configuración del lote (napa, anegamiento, restricciones...). */
    notas: text('notas'),
    superficieHa: numeric('superficie_ha', { precision: 12, scale: 2, mode: 'number' }),
    geom: geographyPolygon('geom'),
    punto: geographyPoint('punto'),
    tipoSuelo: text('tipo_suelo'),
    serieSuelo: text('serie_suelo'),
    aptitud: aptitudEnum('aptitud'),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('lotes_campo_idx').on(t.campoId),
    uniqueIndex('lotes_one_default').on(t.campoId).where(sql`${t.isDefault}`),
  ],
);

export const cultivosCampana = pgTable(
  'cultivos_campana',
  {
    id: pk(),
    loteId: uuid('lote_id')
      .notNull()
      .references(() => lotes.id, { onDelete: 'cascade' }),
    campana: text('campana').notNull(), // '2025/26'
    cultivo: text('cultivo').notNull(),
    fechaSiembra: date('fecha_siembra', { mode: 'string' }),
    fechaCosecha: date('fecha_cosecha', { mode: 'string' }),
    rindeKgHa: numeric('rinde_kg_ha', { precision: 8, scale: 1, mode: 'number' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('cultivos_unq').on(t.loteId, t.campana, t.cultivo)],
);

export const analisisSuelo = pgTable(
  'analisis_suelo',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    loteId: uuid('lote_id')
      .notNull()
      .references(() => lotes.id, { onDelete: 'cascade' }),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    profundidadDesdeCm: integer('profundidad_desde_cm'),
    profundidadHastaCm: integer('profundidad_hasta_cm'),
    laboratorio: text('laboratorio'),
    ph: numeric('ph', { precision: 4, scale: 2, mode: 'number' }),
    moPct: numeric('mo_pct', { precision: 5, scale: 2, mode: 'number' }),
    pPpm: numeric('p_ppm', { precision: 6, scale: 2, mode: 'number' }),
    nNitratosPpm: numeric('n_nitratos_ppm', { precision: 6, scale: 2, mode: 'number' }),
    /** clave → { valor, unidad } */
    otros: jsonb('otros')
      .$type<Record<string, { valor: number; unidad: string }>>()
      .notNull()
      .default({}),
    pdfKey: text('pdf_key'),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('analisis_suelo_campo_fecha_idx').on(t.campoId, t.fecha),
    index('analisis_suelo_lote_idx').on(t.loteId),
  ],
);
