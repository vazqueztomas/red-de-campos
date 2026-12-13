import { DEMO_EMAIL_DOMAIN, isDemoEmail } from '@campos/shared/demo';
import { and, eq, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { campos, users } from '../../db/schema';
import { AppError } from '../../http/errors';

export { DEMO_EMAIL_DOMAIN, isDemoEmail };

/**
 * "Sandbox" del modo demo: las cuentas demo (email `@demo.tranquera.invalid`) y los campos que
 * crearon viven aparte. Un usuario real nunca ve un campo demo (ni en la búsqueda ni por id) y un
 * usuario demo nunca ve un campo real. Así el modo demo no aparece en la app pública ni puede
 * molestar a usuarios reales (solicitudes, invitaciones, métricas).
 */
const DEMO_LIKE = `%@${DEMO_EMAIL_DOMAIN}`;

/** SQL: true si el creador del campo (columna `campos.created_by`) es una cuenta demo. */
export const campoIsDemoSql = () =>
  sql`EXISTS (SELECT 1 FROM ${users} du WHERE du.id = ${campos.createdBy} AND du.email LIKE ${DEMO_LIKE})`;

/** SQL para filtrar campos del mismo sandbox que el usuario. */
export const sameSandboxSql = (user: { email: string }) =>
  isDemoEmail(user.email) ? campoIsDemoSql() : sql`NOT ${campoIsDemoSql()}`;

export async function isDemoCampo(db: DbOrTx, campoId: string): Promise<boolean> {
  const [row] = await db
    .select({ email: users.email })
    .from(campos)
    .innerJoin(users, eq(users.id, campos.createdBy))
    .where(and(eq(campos.id, campoId)));
  return row ? isDemoEmail(row.email) : false;
}

/** 404 si el campo es de otro sandbox (real ↔ demo). Mismo error que un campo inexistente. */
export async function assertSameSandbox(
  db: DbOrTx,
  user: { email: string },
  campoId: string,
): Promise<void> {
  if ((await isDemoCampo(db, campoId)) !== isDemoEmail(user.email)) {
    throw new AppError('not_found', 404, 'Campo no encontrado');
  }
}
