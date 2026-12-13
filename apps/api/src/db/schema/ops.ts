import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_common';
import { campos } from './campos';
import { users } from './identity';

export const notifications = pgTable(
  'notifications',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Texto libre ('access_requested', 'access_decided', 'access_expiring', ...): sin enum para no requerir migraciones. */
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp('read_at', { withTimezone: true }),
    /** Evita duplicar avisos (p. ej. 'expiring:<campoId>:<userId>:<expires_at ISO>'). */
    dedupeKey: text('dedupe_key'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('notifications_user_idx').on(t.userId, t.createdAt.desc()),
    uniqueIndex('notifications_dedupe').on(t.dedupeKey).where(sql`${t.dedupeKey} IS NOT NULL`),
  ],
);

// Append-only: solo inserciones. Sin updated_at.
export const usageEvents = pgTable(
  'usage_events',
  {
    id: pk(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    campoId: uuid('campo_id').references(() => campos.id, { onDelete: 'set null' }),
    /** 'ficha_vista' | 'busqueda' | 'acceso_solicitado' | 'acceso_aprobado' | 'lluvia_cargada' | 'analisis_cargado' | ... */
    type: text('type').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('usage_events_type_idx').on(t.type, t.createdAt),
    index('usage_events_user_idx').on(t.userId),
  ],
);
