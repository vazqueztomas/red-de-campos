import {
  MAX_VISITA_FOTOS,
  VISITA_EDIT_WINDOW_HOURS,
  type Visita,
  type VisitaInput,
  type VisitasQuery,
} from '@campos/shared/visitas';
import { and, desc, eq, gt, isNull, lt, or, type SQL, sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { campoMembers, campos, lotes, users, visitas } from '../../db/schema';
import { geoJson, makePoint } from '../../db/types/geography';
import { AppError } from '../../http/errors';
import type { Role } from '../access/authorize';
import { notify } from '../notifications/notify';
import { assertKeyBelongsToCampo, type Storage } from '../storage';

const READ_TTL_SEC = 600;

const cols = {
  id: visitas.id,
  campoId: visitas.campoId,
  campoNombre: campos.name,
  loteId: visitas.loteId,
  loteNombre: lotes.name,
  authorId: visitas.authorId,
  authorNombre: users.nombre,
  visitadaAt: visitas.visitadaAt,
  nota: visitas.nota,
  ubicacion: geoJson(visitas.ubicacion),
  precisionM: visitas.precisionM,
  fotoKeys: visitas.fotoKeys,
  estado: visitas.estado,
  createdAt: visitas.createdAt,
};

export type VisitaRow = Awaited<ReturnType<typeof baseQuery>>[number];

const baseQuery = (db: DbOrTx) =>
  db
    .select(cols)
    .from(visitas)
    .innerJoin(users, eq(users.id, visitas.authorId))
    .innerJoin(campos, eq(campos.id, visitas.campoId))
    .leftJoin(lotes, eq(lotes.id, visitas.loteId));

export function canEdit(
  row: { authorId: string; createdAt: Date },
  userId: string,
  role: Role,
  now: Date,
) {
  if (role === 'responsable') return true;
  if (row.authorId !== userId) return false;
  return now.getTime() - row.createdAt.getTime() <= VISITA_EDIT_WINDOW_HOURS * 3_600_000;
}

export async function serializeVisita(
  storage: Storage,
  r: VisitaRow,
  editable: boolean,
): Promise<Visita> {
  const fotos = await Promise.all(
    r.fotoKeys.map(async (key) => ({
      key,
      url: await storage.getSignedUrl(key, { method: 'GET', expiresInSec: READ_TTL_SEC }),
    })),
  );
  const pt = r.ubicacion as { coordinates: [number, number] } | null;
  return {
    id: r.id,
    campoId: r.campoId,
    campoNombre: r.campoNombre,
    loteId: r.loteId,
    loteNombre: r.loteNombre,
    authorId: r.authorId,
    authorNombre: r.authorNombre,
    visitadaAt: r.visitadaAt.toISOString(),
    nota: r.nota,
    ubicacion: pt ? { lng: pt.coordinates[0], lat: pt.coordinates[1] } : null,
    precisionM: r.precisionM,
    fotos,
    editable,
    createdAt: r.createdAt.toISOString(),
  };
}

function assertFotos(campoId: string, keys: string[]) {
  if (keys.length > MAX_VISITA_FOTOS) {
    throw new AppError('too_many_fotos', 400, `Máximo ${MAX_VISITA_FOTOS} fotos`);
  }
  for (const key of keys) {
    assertKeyBelongsToCampo(key, campoId);
    if (!key.startsWith(`campos/${campoId}/visita_foto/`)) {
      throw new AppError('invalid_key', 400, 'La clave no es una foto de visita');
    }
  }
}

async function assertLote(db: DbOrTx, campoId: string, loteId: string | null | undefined) {
  if (!loteId) return;
  const [l] = await db
    .select({ id: lotes.id })
    .from(lotes)
    .where(and(eq(lotes.id, loteId), eq(lotes.campoId, campoId)));
  if (!l) throw new AppError('invalid_lote', 400, 'El lote no pertenece al campo');
}

export async function getVisitaRow(db: DbOrTx, id: string): Promise<VisitaRow | null> {
  const [row] = await baseQuery(db).where(eq(visitas.id, id));
  return row ?? null;
}

/**
 * Alta o edición idempotente (el UUID lo genera el cliente). Devuelve `created` para el status.
 * Reenviar el mismo cuerpo después de un corte no duplica ni falla.
 */
export async function upsertVisita(
  db: Db,
  storage: Storage,
  args: {
    userId: string;
    role: Role;
    campoId: string;
    visitaId: string;
    input: VisitaInput;
    now: Date;
  },
): Promise<{ visita: Visita; created: boolean }> {
  const { userId, role, campoId, visitaId, input, now } = args;
  assertFotos(campoId, input.fotoKeys);
  await assertLote(db, campoId, input.loteId);

  const existing = await getVisitaRow(db, visitaId);
  if (existing && (existing.campoId !== campoId || existing.authorId !== userId)) {
    throw new AppError('forbidden', 403, 'No podés modificar esta visita');
  }
  if (existing && !canEdit(existing, userId, role, now)) {
    throw new AppError('edit_window_closed', 403, 'Ya pasó el plazo para editar esta visita');
  }

  const values = {
    loteId: input.loteId ?? null,
    visitadaAt: new Date(input.visitadaAt),
    nota: input.nota,
    ubicacion: input.ubicacion ? makePoint(input.ubicacion.lng, input.ubicacion.lat) : null,
    precisionM: input.ubicacion ? (input.precisionM ?? null) : null,
    fotoKeys: input.fotoKeys,
  };

  if (existing) {
    await db
      .update(visitas)
      .set({ ...values, estado: 'activa' })
      .where(eq(visitas.id, visitaId));
    const dropped = existing.fotoKeys.filter((k) => !input.fotoKeys.includes(k));
    await Promise.allSettled(dropped.map((k) => storage.deleteObject(k)));
  } else {
    await db.transaction(async (tx) => {
      await tx.insert(visitas).values({
        id: visitaId,
        campoId,
        authorId: userId,
        ...values,
        ubicacion: values.ubicacion as never,
      });
      await notifyResponsables(tx, campoId, userId, visitaId, now);
    });
  }
  const row = (await getVisitaRow(db, visitaId))!;
  return {
    visita: await serializeVisita(storage, row, canEdit(row, userId, role, now)),
    created: !existing,
  };
}

async function notifyResponsables(
  tx: DbOrTx,
  campoId: string,
  authorId: string,
  visitaId: string,
  now: Date,
) {
  const recipients = await tx
    .select({ userId: campoMembers.userId })
    .from(campoMembers)
    .where(
      and(
        eq(campoMembers.campoId, campoId),
        eq(campoMembers.role, 'responsable'),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );
  const [info] = await tx
    .select({ campoNombre: campos.name, authorNombre: users.nombre })
    .from(campos)
    .innerJoin(users, eq(users.id, authorId))
    .where(eq(campos.id, campoId));
  for (const r of recipients) {
    if (r.userId === authorId) continue;
    await notify(
      tx,
      r.userId,
      'visita_nueva',
      { campoId, campoName: info?.campoNombre, visitaId, authorNombre: info?.authorNombre },
      `visita:${visitaId}:${r.userId}`,
    );
  }
}

/** Oculta (borrado lógico). Idempotente. Las fotos se conservan para auditoría del responsable. */
export async function ocultarVisita(db: Db, visitaId: string) {
  await db.update(visitas).set({ estado: 'oculta' }).where(eq(visitas.id, visitaId));
}

function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}
function decodeCursor(cursor: string): { at: Date; id: string } {
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const d = new Date(at);
    if (!Number.isNaN(d.getTime()) && typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)) {
      return { at: d, id };
    }
  } catch {
    // cae al error de abajo
  }
  throw new AppError('invalid_cursor', 400, 'Cursor inválido');
}

async function page(
  db: DbOrTx,
  storage: Storage,
  where: SQL[],
  q: Pick<VisitasQuery, 'cursor' | 'limit'>,
  viewer: { userId: string; roleOf: (campoId: string) => Role | null },
  now: Date,
) {
  const c = q.cursor ? decodeCursor(q.cursor) : null;
  const rows = await baseQuery(db)
    .where(
      and(
        eq(visitas.estado, 'activa'),
        ...where,
        c
          ? or(
              lt(visitas.visitadaAt, c.at),
              and(eq(visitas.visitadaAt, c.at), lt(visitas.id, c.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(visitas.visitadaAt), desc(visitas.id))
    .limit(q.limit + 1);
  const slice = rows.slice(0, q.limit);
  const last = slice[slice.length - 1];
  return {
    visitas: await Promise.all(
      slice.map((r) => {
        const role = viewer.roleOf(r.campoId);
        return serializeVisita(storage, r, role ? canEdit(r, viewer.userId, role, now) : false);
      }),
    ),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.visitadaAt, last.id) : null,
  };
}

/** Bitácora de un campo. Sin `visita.read_all` solo se ven las propias. */
export async function listVisitasCampo(
  db: DbOrTx,
  storage: Storage,
  args: {
    campoId: string;
    userId: string;
    role: Role;
    canReadAll: boolean;
    q: VisitasQuery;
    now: Date;
  },
) {
  const { campoId, userId, role, canReadAll, q, now } = args;
  const where: SQL[] = [eq(visitas.campoId, campoId)];
  if (!canReadAll) where.push(eq(visitas.authorId, userId));
  else if (q.authorId) where.push(eq(visitas.authorId, q.authorId));
  if (q.loteId) where.push(eq(visitas.loteId, q.loteId));
  return page(db, storage, where, q, { userId, roleOf: () => role }, now);
}

/** Visitas propias del usuario en campos donde su acceso sigue vigente. */
export async function listMisVisitas(
  db: DbOrTx,
  storage: Storage,
  args: { userId: string; q: Pick<VisitasQuery, 'cursor' | 'limit'>; now: Date },
) {
  const { userId, q, now } = args;
  const memberships = await db
    .select({ campoId: campoMembers.campoId, role: campoMembers.role })
    .from(campoMembers)
    .where(
      and(
        eq(campoMembers.userId, userId),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );
  const roles = new Map(memberships.map((m) => [m.campoId, m.role as Role]));
  if (roles.size === 0) return { visitas: [], nextCursor: null };
  const ids = [...roles.keys()];
  const where = [
    eq(visitas.authorId, userId),
    sql`${visitas.campoId} IN (${sql.join(
      ids.map((i) => sql`${i}::uuid`),
      sql`, `,
    )})`,
  ];
  return page(db, storage, where, q, { userId, roleOf: (id) => roles.get(id) ?? null }, now);
}
