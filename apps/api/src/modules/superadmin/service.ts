import { DEMO_EMAIL_DOMAIN } from '@campos/shared/demo';
import { maskPhone } from '@campos/shared/superadmin';
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { campos, sessions, users } from '../../db/schema';
import { AppError } from '../../http/errors';

const DEMO_LIKE = `%@${DEMO_EMAIL_DOMAIN}`;
export const PAGE_SIZE = 50;

const likeOf = (q?: string) => (q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null);

export type AdminUserRow = {
  id: string;
  nombre: string;
  email: string;
  actividad: string;
  empresa: string | null;
  isAdmin: boolean;
  emailVerified: boolean;
  suspendedAt: string | null;
  createdAt: string;
  camposResponsable: number;
  ultimaActividad: string | null;
  telefono: string | null;
};

/** Lista de cuentas reales (sin las demo). El teléfono sale enmascarado. */
export async function listUsers(db: Db, opts: { q?: string; page: number }) {
  const like = likeOf(opts.q);
  const filter = like
    ? sql`AND (immutable_unaccent(u.nombre) ILIKE immutable_unaccent(${like}) OR u.email ILIKE ${like})`
    : sql``;
  const res = await db.execute<AdminUserRow & { telefonoRaw: string | null; total: number }>(sql`
    SELECT u.id, u.nombre, u.email, u.actividad, u.empresa, u.is_admin AS "isAdmin",
      (u.email_verified_at IS NOT NULL) AS "emailVerified", u.suspended_at AS "suspendedAt",
      u.created_at AS "createdAt", u.telefono AS "telefonoRaw",
      (SELECT count(*) FROM campo_members m WHERE m.user_id = u.id AND m.role = 'responsable')::int AS "camposResponsable",
      GREATEST(
        (SELECT max(created_at) FROM usage_events e WHERE e.user_id = u.id),
        (SELECT max(created_at) FROM sessions s WHERE s.user_id = u.id AND s.impersonated_by IS NULL)
      ) AS "ultimaActividad",
      count(*) OVER ()::int AS total
    FROM users u
    WHERE u.email NOT LIKE ${DEMO_LIKE} ${filter}
    ORDER BY u.created_at DESC, u.id
    LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
  `);
  return {
    items: res.rows.map(({ telefonoRaw, total: _t, ...r }) => ({
      ...r,
      telefono: maskPhone(telefonoRaw),
    })),
    total: Number(res.rows[0]?.total ?? 0),
    page: opts.page,
    pageSize: PAGE_SIZE,
  };
}

/** Ficha de una cuenta: perfil (teléfono enmascarado), campos, solicitudes y actividad reciente. */
export async function getUserDetail(db: Db, id: string, now: Date) {
  const [u] = await db
    .select({
      id: users.id,
      nombre: users.nombre,
      email: users.email,
      telefono: users.telefono,
      actividad: users.actividad,
      empresa: users.empresa,
      isAdmin: users.isAdmin,
      emailVerifiedAt: users.emailVerifiedAt,
      suspendedAt: users.suspendedAt,
      suspendedReason: users.suspendedReason,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, id));
  if (!u) throw new AppError('not_found', 404, 'Usuario no encontrado');
  const nowIso = now.toISOString();
  const camposRes = await db.execute<{
    id: string;
    name: string;
    role: string;
    expiresAt: string | null;
    hidden: boolean;
  }>(sql`
    SELECT c.id, c.name, m.role, m.expires_at AS "expiresAt", c.hidden
    FROM campo_members m JOIN campos c ON c.id = m.campo_id
    WHERE m.user_id = ${id} AND c.deleted_at IS NULL
      AND (m.expires_at IS NULL OR m.expires_at > ${nowIso}::timestamptz)
    ORDER BY m.role, c.name
  `);
  const solicitudes = await db.execute<{ status: string; n: number }>(sql`
    SELECT status, count(*)::int AS n FROM access_requests WHERE user_id = ${id} GROUP BY status
  `);
  const eventos = await db.execute<{
    type: string;
    campoName: string | null;
    createdAt: string;
  }>(sql`
    SELECT e.type, c.name AS "campoName", e.created_at AS "createdAt"
    FROM usage_events e LEFT JOIN campos c ON c.id = e.campo_id
    WHERE e.user_id = ${id} ORDER BY e.created_at DESC LIMIT 20
  `);
  const [ses] = (
    await db.execute<{ activas: number; ultima: string | null }>(sql`
    SELECT count(*) FILTER (WHERE expires_at > ${nowIso}::timestamptz AND impersonated_by IS NULL)::int AS activas,
      max(created_at) FILTER (WHERE impersonated_by IS NULL) AS ultima
    FROM sessions WHERE user_id = ${id}
  `)
  ).rows;
  const { telefono, emailVerifiedAt, ...rest } = u;
  return {
    ...rest,
    emailVerified: emailVerifiedAt !== null,
    telefono: maskPhone(telefono),
    tieneTelefono: !!telefono,
    campos: camposRes.rows,
    solicitudes: Object.fromEntries(solicitudes.rows.map((r) => [r.status, Number(r.n)])),
    eventosRecientes: eventos.rows,
    sesionesActivas: Number(ses?.activas ?? 0),
    ultimoIngreso: ses?.ultima ?? null,
  };
}

export async function revealUserPhone(db: Db, id: string) {
  const [u] = await db.select({ telefono: users.telefono }).from(users).where(eq(users.id, id));
  if (!u) throw new AppError('not_found', 404, 'Usuario no encontrado');
  return { telefono: u.telefono };
}

export async function getUserBasic(db: Db, id: string) {
  const [u] = await db
    .select({ id: users.id, email: users.email, suspendedAt: users.suspendedAt })
    .from(users)
    .where(eq(users.id, id));
  if (!u) throw new AppError('not_found', 404, 'Usuario no encontrado');
  return u;
}

/** Suspende: no puede volver a entrar y se cierran todas sus sesiones. */
export async function suspendUser(db: Db, id: string, motivo: string, now: Date) {
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ suspendedAt: now, suspendedReason: motivo, updatedAt: now })
      .where(eq(users.id, id));
    await tx.delete(sessions).where(eq(sessions.userId, id));
  });
}

export async function unsuspendUser(db: Db, id: string, now: Date) {
  await db
    .update(users)
    .set({ suspendedAt: null, suspendedReason: null, updatedAt: now })
    .where(eq(users.id, id));
}

export type AdminCampoRow = {
  id: string;
  name: string;
  localidad: string;
  provincia: string | null;
  superficieHa: number;
  responsable: string | null;
  responsableId: string | null;
  miembros: number;
  lluvias: number;
  hidden: boolean;
  moderatedHiddenAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  contactoTelefono: string | null;
};

/** Campos reales (sin los demo), incluidos los ocultos y borrados. */
export async function listCampos(db: Db, opts: { q?: string; page: number }) {
  const like = likeOf(opts.q);
  const filter = like
    ? sql`AND (immutable_unaccent(c.name) ILIKE immutable_unaccent(${like})
        OR immutable_unaccent(c.localidad) ILIKE immutable_unaccent(${like}))`
    : sql``;
  const res = await db.execute<AdminCampoRow & { telRaw: string | null; total: number }>(sql`
    SELECT c.id, c.name, c.localidad, a1.name AS provincia, c.superficie_ha::float AS "superficieHa",
      r.nombre AS responsable, r.id AS "responsableId",
      (SELECT count(*) FROM campo_members m WHERE m.campo_id = c.id)::int AS miembros,
      (SELECT count(*) FROM lluvias l WHERE l.campo_id = c.id)::int AS lluvias,
      c.hidden, c.moderated_hidden_at AS "moderatedHiddenAt", c.deleted_at AS "deletedAt",
      c.created_at AS "createdAt", c.contacto_telefono AS "telRaw",
      count(*) OVER ()::int AS total
    FROM campos c
    JOIN users cu ON cu.id = c.created_by
    LEFT JOIN admin_areas a1 ON a1.id = c.area1_id
    LEFT JOIN LATERAL (
      SELECT u.id, u.nombre FROM campo_members m JOIN users u ON u.id = m.user_id
      WHERE m.campo_id = c.id AND m.role = 'responsable' ORDER BY m.created_at LIMIT 1
    ) r ON true
    WHERE cu.email NOT LIKE ${DEMO_LIKE} ${filter}
    ORDER BY c.created_at DESC, c.id
    LIMIT ${PAGE_SIZE} OFFSET ${(opts.page - 1) * PAGE_SIZE}
  `);
  return {
    items: res.rows.map(({ telRaw, total: _t, ...r }) => ({
      ...r,
      contactoTelefono: maskPhone(telRaw),
    })),
    total: Number(res.rows[0]?.total ?? 0),
    page: opts.page,
    pageSize: PAGE_SIZE,
  };
}

export async function revealCampoPhone(db: Db, id: string) {
  const [c] = await db
    .select({ telefono: campos.contactoTelefono })
    .from(campos)
    .where(eq(campos.id, id));
  if (!c) throw new AppError('not_found', 404, 'Campo no encontrado');
  return { telefono: c.telefono };
}

/** Ocultar por moderación: sale de la búsqueda y de la ficha pública; el responsable no lo puede mostrar. */
export async function setCampoModerationHidden(db: Db, id: string, hide: boolean, now: Date) {
  const [row] = await db
    .update(campos)
    .set(
      hide
        ? { hidden: true, moderatedHiddenAt: now, updatedAt: now }
        : { hidden: false, moderatedHiddenAt: null, updatedAt: now },
    )
    .where(and(eq(campos.id, id)))
    .returning({ id: campos.id, name: campos.name });
  if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
  return row;
}
