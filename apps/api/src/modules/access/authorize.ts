import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { campoMembers, campos } from '../../db/schema';
import { AppError } from '../../http/errors';

export type Role = (typeof campoMembers.$inferSelect)['role'];

export type Action =
  | 'campo.read_full'
  | 'campo.write_data'
  | 'novedad.create'
  | 'visita.create'
  | 'visita.read_all'
  | 'campo.edit'
  | 'campo.manage_access'
  | 'campo.delete'
  | 'campo.export';

// Sección 5 del diseño. Única fuente de verdad de los permisos.
export const MATRIX: Record<Role, Action[]> = {
  responsable: [
    'campo.read_full',
    'campo.write_data',
    'novedad.create',
    'visita.create',
    'visita.read_all',
    'campo.edit',
    'campo.manage_access',
    'campo.delete',
    'campo.export',
  ],
  editor: [
    'campo.read_full',
    'campo.write_data',
    'novedad.create',
    'visita.create',
    'visita.read_all',
  ],
  lector: ['campo.read_full', 'novedad.create', 'visita.create'],
};

/** Rol vigente del usuario en el campo, o null (sin acceso o acceso vencido). */
export async function getActiveRole(
  db: DbOrTx,
  userId: string,
  campoId: string,
  now: Date = new Date(),
): Promise<Role | null> {
  const [row] = await db
    .select({ role: campoMembers.role })
    .from(campoMembers)
    .where(
      and(
        eq(campoMembers.campoId, campoId),
        eq(campoMembers.userId, userId),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );
  return row?.role ?? null;
}

/**
 * Ninguna ruta lee ni escribe datos de un campo sin pasar por acá.
 * Devuelve el rol si la acción está permitida; si no, 403 `forbidden`.
 * Campo inexistente o borrado → 404 `not_found`.
 */
export async function authorize(
  db: DbOrTx,
  userId: string,
  campoId: string,
  action: Action,
  now: Date = new Date(),
): Promise<Role> {
  const [campo] = await db
    .select({ id: campos.id })
    .from(campos)
    .where(and(eq(campos.id, campoId), isNull(campos.deletedAt)));
  if (!campo) throw new AppError('not_found', 404, 'Campo no encontrado');

  const role = await getActiveRole(db, userId, campoId, now);
  if (!role || !MATRIX[role].includes(action)) {
    throw new AppError('forbidden', 403, 'No tenés permiso para esta acción');
  }
  return role;
}
