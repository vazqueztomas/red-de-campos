import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_common';

export const countries = pgTable(
  'countries',
  {
    code: text('code').primaryKey(), // AR, UY, PY
    name: text('name').notNull(),
    campaignStartMonth: smallint('campaign_start_month').notNull().default(7),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check('countries_campaign_month', sql`${t.campaignStartMonth} BETWEEN 1 AND 12`)],
);

export const adminAreas = pgTable(
  'admin_areas',
  {
    id: pk(),
    countryCode: text('country_code')
      .notNull()
      .references(() => countries.code),
    level: integer('level').notNull(), // 1 = provincia/departamento, 2 = partido/distrito
    parentId: uuid('parent_id').references((): AnyPgColumn => adminAreas.id),
    name: text('name').notNull(),
    // Código externo (p. ej. Georef AR) para que el seed sea idempotente.
    code: text('code'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('admin_areas_lookup_idx').on(t.countryCode, t.level, t.parentId),
    uniqueIndex('admin_areas_code_unq')
      .on(t.countryCode, t.level, t.code)
      .where(sql`${t.code} IS NOT NULL`),
  ],
);
