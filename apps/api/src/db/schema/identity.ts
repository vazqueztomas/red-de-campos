import {
  type AnyPgColumn,
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, pk, updatedAt } from './_common';

export const actividadEnum = pgEnum('actividad', [
  'productor',
  'muestreador',
  'agronomo',
  'contratista',
  'otro',
]);

export const users = pgTable('users', {
  id: pk(),
  email: text('email').notNull().unique(), // siempre en minúsculas
  passwordHash: text('password_hash').notNull(), // argon2id
  nombre: text('nombre').notNull(),
  telefono: text('telefono'),
  actividad: actividadEnum('actividad').notNull().default('otro'),
  empresa: text('empresa'),
  isAdmin: boolean('is_admin').notNull().default(false),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  /** Suspendida por el super admin: no puede iniciar sesión y sus sesiones se borran. */
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  suspendedReason: text('suspended_reason'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// id = sha256(token) en hex; el token en claro solo vive en la cookie.
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    userAgent: text('user_agent'),
    /** "Ver como" del super admin: sesión de solo lectura abierta por este usuario. */
    impersonatedBy: uuid('impersonated_by').references((): AnyPgColumn => users.id, {
      onDelete: 'cascade',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const consents = pgTable(
  'consents',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    termsVersion: text('terms_version').notNull(),
    aggregateDataOk: boolean('aggregate_data_ok').notNull().default(false),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('consents_user_idx').on(t.userId)],
);

export const emailTokenTypeEnum = pgEnum('email_token_type', ['verify_email', 'reset_password']);

// Tokens de verificación de email y reset de contraseña (2.3): se guarda solo el hash, un solo uso.
export const emailTokens = pgTable(
  'email_tokens',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: emailTokenTypeEnum('type').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('email_tokens_user_idx').on(t.userId)],
);
