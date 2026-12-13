import type { UpdateReporteInput } from '@campos/shared/moderation';
import { and, count, desc, eq, gt, ne } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { campoMembers, campos, reportes, users } from '../../db/schema';
import { AppError } from '../../http/errors';

export const MAX_REPORTES_POR_DIA = 5;
const DAY_MS = 24 * 3600 * 1000;

export async function createReporte(
  db: Db,
  reporterId: string,
  campoId: string,
  input: { tipo: (typeof reportes.$inferInsert)['tipo']; detalle?: string },
  now: Date,
) {
  const [campo] = await db
    .select({ id: campos.id, deletedAt: campos.deletedAt })
    .from(campos)
    .where(eq(campos.id, campoId));
  if (!campo || campo.deletedAt) throw new AppError('not_found', 404, 'Campo no encontrado');

  const [{ n }] = await db
    .select({ n: count() })
    .from(reportes)
    .where(
      and(
        eq(reportes.reporterId, reporterId),
        gt(reportes.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  if (n >= MAX_REPORTES_POR_DIA) {
    throw new AppError('rate_limited', 429, 'Llegaste al límite de 5 reportes por día');
  }
  const [row] = await db
    .insert(reportes)
    .values({
      campoId,
      reporterId,
      tipo: input.tipo,
      detalle: input.detalle || null,
      createdAt: now,
    })
    .returning();
  return row!;
}

export async function listReportes(db: Db, status?: (typeof reportes.$inferSelect)['status']) {
  return db
    .select({
      id: reportes.id,
      campoId: reportes.campoId,
      campoName: campos.name,
      campoHidden: campos.hidden,
      reporterId: reportes.reporterId,
      reporterNombre: users.nombre,
      tipo: reportes.tipo,
      detalle: reportes.detalle,
      status: reportes.status,
      nota: reportes.nota,
      resolvedBy: reportes.resolvedBy,
      resolvedAt: reportes.resolvedAt,
      createdAt: reportes.createdAt,
    })
    .from(reportes)
    .innerJoin(campos, eq(campos.id, reportes.campoId))
    .innerJoin(users, eq(users.id, reportes.reporterId))
    .where(status ? eq(reportes.status, status) : undefined)
    .orderBy(desc(reportes.createdAt));
}

/** Actualiza el reporte y ejecuta la acción opcional, todo en una transacción. */
export async function updateReporte(
  db: Db,
  adminId: string,
  id: string,
  input: UpdateReporteInput,
  now: Date,
) {
  return db.transaction(async (tx) => {
    const [rep] = await tx.select().from(reportes).where(eq(reportes.id, id)).for('update');
    if (!rep) throw new AppError('not_found', 404, 'Reporte no encontrado');

    const accion = input.accion;
    if (accion?.tipo === 'transferir_responsable') {
      const [target] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, accion.userId));
      if (!target) throw new AppError('not_found', 404, 'Usuario no encontrado');
      // Primero se agrega el nuevo y después se quitan los anteriores: nunca queda el campo sin responsable.
      await tx
        .insert(campoMembers)
        .values({
          campoId: rep.campoId,
          userId: target.id,
          role: 'responsable',
          expiresAt: null,
          grantedBy: adminId,
        })
        .onConflictDoUpdate({
          target: [campoMembers.campoId, campoMembers.userId],
          set: { role: 'responsable', expiresAt: null, grantedBy: adminId, updatedAt: now },
        });
      await tx
        .delete(campoMembers)
        .where(
          and(
            eq(campoMembers.campoId, rep.campoId),
            eq(campoMembers.role, 'responsable'),
            ne(campoMembers.userId, target.id),
          ),
        );
    } else if (accion?.tipo === 'ocultar_campo') {
      await tx
        .update(campos)
        .set({ hidden: true, moderatedHiddenAt: now, updatedAt: now })
        .where(eq(campos.id, rep.campoId));
    }

    const abierto = input.status === 'abierto';
    const [row] = await tx
      .update(reportes)
      .set({
        status: input.status,
        nota: input.nota ?? rep.nota,
        resolvedBy: abierto ? null : adminId,
        resolvedAt: abierto ? null : now,
        updatedAt: now,
      })
      .where(eq(reportes.id, id))
      .returning();
    return row!;
  });
}
