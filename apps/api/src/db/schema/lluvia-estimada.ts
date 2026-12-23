import {
  date,
  index,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, pk } from './_common';

/**
 * Estación meteorológica de una red pública (hoy INTA SIGA). La lluvia estimada de un campo sale
 * de las estaciones cercanas a su ubicación PÚBLICA.
 */
export const estacionesLluvia = pgTable(
  'estaciones_lluvia',
  {
    id: pk(),
    /** `inta_siga`. */
    fuente: text('fuente').notNull(),
    /** Id de la estación en la red de origen. */
    externoId: text('externo_id').notNull(),
    nombre: text('nombre').notNull(),
    provincia: text('provincia'),
    lat: numeric('lat', { precision: 8, scale: 4, mode: 'number' }).notNull(),
    lng: numeric('lng', { precision: 8, scale: 4, mode: 'number' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('estaciones_lluvia_unq').on(t.fuente, t.externoId)],
);

/** Lluvia diaria medida por una estación (mm del día `fecha`). */
export const estacionesLluviaDiario = pgTable(
  'estaciones_lluvia_diario',
  {
    estacionId: uuid('estacion_id')
      .notNull()
      .references(() => estacionesLluvia.id, { onDelete: 'cascade' }),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    mm: numeric('mm', { precision: 6, scale: 1, mode: 'number' }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.estacionId, t.fecha] }),
    index('estaciones_lluvia_diario_fecha').on(t.fecha),
  ],
);

/**
 * Celda de 0,05° de CHIRPS (satélite con ajuste por estaciones) que se sincroniza porque algún campo
 * no tiene estaciones cerca. Solo se guarda el centro del píxel.
 */
export const chirpsCeldas = pgTable(
  'chirps_celdas',
  {
    id: pk(),
    lat: numeric('lat', { precision: 8, scale: 3, mode: 'number' }).notNull(),
    lng: numeric('lng', { precision: 8, scale: 3, mode: 'number' }).notNull(),
    syncedAt: timestamp('synced_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('chirps_celdas_unq').on(t.lat, t.lng)],
);

export const chirpsDiario = pgTable(
  'chirps_diario',
  {
    celdaId: uuid('celda_id')
      .notNull()
      .references(() => chirpsCeldas.id, { onDelete: 'cascade' }),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    mm: numeric('mm', { precision: 6, scale: 1, mode: 'number' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.celdaId, t.fecha] })],
);
