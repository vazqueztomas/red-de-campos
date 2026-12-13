import {
  date,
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
 * Celda de la grilla de un proveedor de clima (p. ej. NASA POWER, 0,5° × 0,625°). Al proveedor
 * solo se le pide el centro de la celda: nunca la ubicación de un campo.
 */
export const climaCeldas = pgTable(
  'clima_celdas',
  {
    id: pk(),
    /** `nasa_power`. */
    fuente: text('fuente').notNull(),
    lat: numeric('lat', { precision: 8, scale: 4, mode: 'number' }).notNull(),
    lng: numeric('lng', { precision: 8, scale: 4, mode: 'number' }).notNull(),
    /** Primer y último día con dato guardado. */
    desde: date('desde', { mode: 'string' }),
    hasta: date('hasta', { mode: 'string' }),
    /** Última sincronización exitosa con el proveedor. */
    syncedAt: timestamp('synced_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('clima_celdas_unq').on(t.fuente, t.lat, t.lng)],
);

/** Dato diario de una celda. Los valores que el proveedor no tiene quedan en null. */
export const climaDiario = pgTable(
  'clima_diario',
  {
    celdaId: uuid('celda_id')
      .notNull()
      .references(() => climaCeldas.id, { onDelete: 'cascade' }),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    lluviaMm: numeric('lluvia_mm', { precision: 6, scale: 1, mode: 'number' }),
    tmax: numeric('tmax', { precision: 4, scale: 1, mode: 'number' }),
    tmin: numeric('tmin', { precision: 4, scale: 1, mode: 'number' }),
    /** Fracción de saturación (0 a 1). */
    humedadSuperficial: numeric('humedad_superficial', { precision: 4, scale: 3, mode: 'number' }),
    humedadRaices: numeric('humedad_raices', { precision: 4, scale: 3, mode: 'number' }),
  },
  (t) => [primaryKey({ columns: [t.celdaId, t.fecha] })],
);
