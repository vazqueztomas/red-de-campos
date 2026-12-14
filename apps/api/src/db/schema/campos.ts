import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { geographyPoint } from '../types/geography';
import { createdAt, pk, updatedAt } from './_common';
import { adminAreas, countries } from './geo';
import { users } from './identity';

export const roleEnum = pgEnum('campo_role', ['responsable', 'editor', 'lector']);
export const accessRequestStatusEnum = pgEnum('access_request_status', [
  'pending',
  'approved',
  'rejected',
  'cancelled',
]);

export const campos = pgTable(
  'campos',
  {
    id: pk(),
    name: text('name').notNull(),
    countryCode: text('country_code')
      .notNull()
      .references(() => countries.code),
    area1Id: uuid('area1_id').references(() => adminAreas.id),
    area2Id: uuid('area2_id').references(() => adminAreas.id),
    localidad: text('localidad').notNull(),
    /** PRIVADA: solo sale en la ficha completa. */
    location: geographyPoint('location').notNull(),
    /** PÚBLICA: el punto real desplazado 1-3 km, fijo desde la creación. */
    locationPublic: geographyPoint('location_public').notNull(),
    superficieHa: numeric('superficie_ha', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    fotoKey: text('foto_key'),
    comoLlegar: text('como_llegar'),
    contactoNombre: text('contacto_nombre'),
    contactoTelefono: text('contacto_telefono'),
    /**
     * Quién ve el contacto (nombre y teléfono): 'nadie' (solo el responsable), 'miembros'
     * (default: quienes tienen acceso) o 'cuentas' (cualquier usuario registrado, pidiéndolo
     * con `GET /campos/:id/contacto`; nunca en la búsqueda ni en la ficha pública).
     */
    contactoVisibilidad: text('contacto_visibilidad').notNull().default('miembros'),
    /**
     * Qué ve quien aún no tiene acceso: 'nada' (default), 'lluvias' o 'basicos' (lluvias y
     * cultivos de la campaña). Lo pide `GET /campos/:id/publico`.
     */
    datosPublicos: text('datos_publicos').notNull().default('nada'),
    showResponsableName: boolean('show_responsable_name').notNull().default(false),
    hidden: boolean('hidden').notNull().default(false),
    /** Oculto por el super admin: el responsable no puede volver a mostrarlo. */
    moderatedHiddenAt: timestamp('moderated_hidden_at', { withTimezone: true }),
    modoLotes: boolean('modo_lotes').notNull().default(false),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('campos_area1_idx').on(t.area1Id),
    index('campos_area2_idx').on(t.area2Id),
    index('campos_created_by_idx').on(t.createdBy),
    index('campos_location_public_gix').using('gist', t.locationPublic),
    index('campos_location_gix').using('gist', t.location),
    check(
      'campos_contacto_visibilidad_check',
      sql`${t.contactoVisibilidad} IN ('nadie', 'miembros', 'cuentas')`,
    ),
    check('campos_datos_publicos_check', sql`${t.datosPublicos} IN ('nada', 'lluvias', 'basicos')`),
    // búsqueda sin tildes: "La Union" encuentra "La Unión"
    index('campos_name_trgm').using('gin', sql`immutable_unaccent(${t.name}) gin_trgm_ops`),
    index('campos_localidad_trgm').using(
      'gin',
      sql`immutable_unaccent(${t.localidad}) gin_trgm_ops`,
    ),
  ],
);

export const campoMembers = pgTable(
  'campo_members',
  {
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    /** null = sin vencimiento. Vigente si `expires_at IS NULL OR expires_at > now()`. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    grantedBy: uuid('granted_by').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.campoId, t.userId] }),
    index('campo_members_user_idx').on(t.userId),
  ],
);

export const accessRequests = pgTable(
  'access_requests',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    message: text('message'),
    status: accessRequestStatusEnum('status').notNull().default('pending'),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** SHA-256 del token del email; un solo uso. */
    decisionTokenHash: text('decision_token_hash'),
    /** El token vence a los 7 días de creada la solicitud. */
    decisionTokenExpiresAt: timestamp('decision_token_expires_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('access_requests_campo_status_idx').on(t.campoId, t.status),
    index('access_requests_user_idx').on(t.userId),
    uniqueIndex('access_requests_token_unq')
      .on(t.decisionTokenHash)
      .where(sql`${t.decisionTokenHash} IS NOT NULL`),
    uniqueIndex('access_requests_one_pending')
      .on(t.campoId, t.userId)
      .where(sql`${t.status} = 'pending'`),
  ],
);

export const invitations = pgTable(
  'invitations',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    email: text('email').notNull(), // minúsculas
    role: roleEnum('role').notNull(),
    /** Duración del acceso que se otorga (no del token). null = sin vencimiento. */
    expiresAtAccess: timestamp('expires_at_access', { withTimezone: true }),
    tokenHash: text('token_hash').notNull().unique(),
    /** El token vence a los 14 días. */
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    invitedBy: uuid('invited_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('invitations_email_idx').on(t.email), index('invitations_campo_idx').on(t.campoId)],
);

/**
 * Links de invitación (sin email): el responsable comparte un link por WhatsApp o un QR.
 * El token se guarda solo como SHA-256. `maxUses` 1 = para una persona.
 */
export const inviteLinks = pgTable(
  'invite_links',
  {
    id: pk(),
    campoId: uuid('campo_id')
      .notNull()
      .references(() => campos.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    /** Días de acceso contados desde que la persona entra. null = sin vencimiento. */
    accessDays: integer('access_days'),
    /** Para quién es (texto libre del responsable, p. ej. "Juan, el muestreador"). */
    label: text('label'),
    tokenHash: text('token_hash').notNull().unique(),
    /** Hasta cuándo sirve el link. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    maxUses: integer('max_uses').notNull().default(1),
    usesCount: integer('uses_count').notNull().default(0),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('invite_links_campo_idx').on(t.campoId)],
);

/** Auditoría: quién entró con qué link y con qué rol. */
export const inviteLinkUses = pgTable(
  'invite_link_uses',
  {
    inviteLinkId: uuid('invite_link_id')
      .notNull()
      .references(() => inviteLinks.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.inviteLinkId, t.userId] }),
    index('invite_link_uses_user_idx').on(t.userId),
  ],
);
