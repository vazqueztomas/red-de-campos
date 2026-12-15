import { boolean, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './_common';
import { adminAreas } from './geo';
import { users } from './identity';

/** Perfil opcional de profesional (directorio). Nace oculto: `visible` es un opt-in de la persona. */
export const perfilesProfesionales = pgTable('perfiles_profesionales', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  visible: boolean('visible').notNull().default(false),
  tipo: text('tipo').notNull().default('muestreador'),
  especialidades: text('especialidades').array().notNull().default([]),
  bio: text('bio').notNull().default(''),
  /** Zona de trabajo: provincia y, opcionalmente, partidos (admin_areas). */
  area1Id: uuid('area1_id').references(() => adminAreas.id, { onDelete: 'set null' }),
  area2Ids: uuid('area2_ids').array().notNull().default([]),
  /** Ocultado por moderación (super admin): el perfil no se lista aunque `visible` sea true. */
  moderatedHiddenAt: timestamp('moderated_hidden_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
