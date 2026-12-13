import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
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

/**
 * Cola de trabajos en la misma base (reemplaza a pg-boss: en Vercel no hay proceso que quede
 * escuchando). Los jobs se procesan justo después de responder (`waitUntil`) y el cron diario
 * (`/v1/cron/daily`) drena los reintentos pendientes. Se toman con
 * `FOR UPDATE SKIP LOCKED`, los corre y reintenta con backoff.
 */
export const jobs = pgTable(
  'jobs',
  {
    id: pk(),
    name: text('name').notNull(),
    data: jsonb('data').$type<unknown>().notNull().default({}),
    /** 'pending' | 'running' | 'done' | 'failed' (texto, sin enum). */
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(4),
    /** Cuándo puede correr (demora inicial o próximo reintento). */
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    /** Si un worker muere a mitad de camino, el job vuelve a tomarse pasado este instante. */
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastError: text('last_error'),
    /** Evita encolar dos veces el mismo trabajo lógico (por cola). */
    singletonKey: text('singleton_key'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('jobs_pending_idx').on(t.status, t.runAt),
    uniqueIndex('jobs_singleton')
      .on(t.name, t.singletonKey)
      .where(sql`${t.singletonKey} IS NOT NULL`),
    check('jobs_status_check', sql`${t.status} IN ('pending', 'running', 'done', 'failed')`),
  ],
);

/** Límites de frecuencia (ventana fija) compartidos entre instancias serverless. */
export const rateLimits = pgTable('rate_limits', {
  /** '<limiter>:<clave>', p. ej. 'login:1.2.3.4' o 'search:<userId>'. */
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
});
