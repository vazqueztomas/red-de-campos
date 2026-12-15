import { and, eq, gt, isNull, ne, or } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { campoMembers, campos } from '../../db/schema';
import { notify } from '../notifications/notify';
import type { LluviaRow } from './service';

/**
 * Avisa al resto de las personas con acceso vigente al campo que se cargó una lluvia. A lo sumo
 * un aviso por persona y campo por día (si cargan varios pluviómetros, no se repite), y nunca a
 * quien la cargó. Los datos del aviso (nombre del campo y mm) ya los ve quien tiene acceso.
 */
export async function notifyLluviaCargada(
  db: Db,
  now: Date,
  authorId: string,
  campoId: string,
  lluvia: Pick<LluviaRow, 'mm' | 'fecha'>,
): Promise<void> {
  const [campo] = await db
    .select({ name: campos.name })
    .from(campos)
    .where(and(eq(campos.id, campoId), isNull(campos.deletedAt)));
  if (!campo) return;
  const members = await db
    .select({ userId: campoMembers.userId })
    .from(campoMembers)
    .where(
      and(
        eq(campoMembers.campoId, campoId),
        ne(campoMembers.userId, authorId),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );
  const day = now.toISOString().slice(0, 10);
  for (const m of members) {
    await notify(
      db,
      m.userId,
      'lluvia_cargada',
      { campoId, campoName: campo.name, mm: Number(lluvia.mm), fecha: lluvia.fecha },
      `lluvia:${campoId}:${m.userId}:${day}`,
    );
  }
}
