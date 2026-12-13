import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_common';
import { users } from './identity';

/**
 * Auditoría del modo super admin (append-only): quién hizo qué, sobre qué y desde dónde.
 * Nunca guarda contraseñas, tokens ni el dato revelado (solo que se reveló).
 */
export const adminAudit = pgTable(
  'admin_audit',
  {
    id: pk(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    /** 'desbloquear', 'ver_usuario', 'revelar_telefono', 'suspender', 'ver_como', ... */
    action: text('action').notNull(),
    /** 'user' | 'campo' | 'reporte' | 'flag' | 'export' | 'demo' | null */
    targetType: text('target_type'),
    targetId: text('target_id'),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [
    index('admin_audit_created_idx').on(t.createdAt),
    index('admin_audit_target_idx').on(t.targetType, t.targetId),
  ],
);

/** Interruptores de funciones que el super admin cambia sin desplegar. Sin fila = valor por defecto. */
export const featureFlags = pgTable('feature_flags', {
  key: text('key').primaryKey(),
  enabled: boolean('enabled').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: updatedAt(),
});

/** Errores 5xx de la API (para el tablero). El mensaje se recorta y no incluye el cuerpo del pedido. */
export const appErrors = pgTable(
  'app_errors',
  {
    id: pk(),
    method: text('method').notNull(),
    route: text('route').notNull(),
    status: integer('status').notNull(),
    message: text('message'),
    createdAt: createdAt(),
  },
  (t) => [index('app_errors_created_idx').on(t.createdAt)],
);

/** Última corrida de cada trabajo programado (p. ej. el diario con el aviso de vencimientos). */
export const cronRuns = pgTable('cron_runs', {
  name: text('name').primaryKey(),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }).notNull(),
  ok: boolean('ok').notNull(),
  result: jsonb('result').$type<Record<string, unknown>>().notNull().default({}),
});
