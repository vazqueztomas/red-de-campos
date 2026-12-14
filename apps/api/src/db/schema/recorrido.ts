import { doublePrecision, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { createdAt } from './_common';

/**
 * Caché de rutas por par de puntos (coordenadas redondeadas a 4 decimales, unos 11 m). Evita
 * volver a pagar el ruteo de un par ya calculado. Solo guarda rutas reales (no estimaciones).
 */
export const rutaCache = pgTable('ruta_cache', {
  /** `lat,lng>lat,lng` con 4 decimales. */
  key: text('key').primaryKey(),
  km: doublePrecision('km').notNull(),
  minutos: doublePrecision('minutos').notNull(),
  /** `arcgis`. */
  fuente: text('fuente').notNull(),
  createdAt: createdAt(),
});

/** Caché del pronóstico por celda de 0,1° (nunca se pide la ubicación exacta de un campo). */
export const pronosticoCache = pgTable('pronostico_cache', {
  /** `metno:lat,lng` del centro de la celda. */
  key: text('key').primaryKey(),
  /** `[{ fecha: 'YYYY-MM-DDTHH:00Z', mm }]` por tramos de 6 h. */
  data: jsonb('data').notNull().$type<Array<{ t: string; mm: number }>>(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
});
