import { createHash, randomBytes } from 'node:crypto';
import { and, asc, eq, gt, isNull, ne, or } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { campoMembers, campos, invitations, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { Jobs } from '../jobs';
import { notify } from '../notifications/notify';
import type { Track } from '../usage/track';

type Role = (typeof campoMembers.$inferSelect)['role'];

export const INVITATION_TOKEN_TTL_MS = 14 * 24 * 3600 * 1000;

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

/** Bloquea la fila del campo: serializa los cambios de miembros de un mismo campo. */
async function lockCampo(tx: DbOrTx, campoId: string) {
  const [campo] = await tx
    .select({ id: campos.id, name: campos.name })
    .from(campos)
    .where(and(eq(campos.id, campoId), isNull(campos.deletedAt)))
    .for('update');
  if (!campo) throw new AppError('not_found', 404, 'Campo no encontrado');
  return campo;
}

/** Hay otro responsable vigente (distinto de `userId`) en el campo. */
async function hasOtherActiveResponsable(tx: DbOrTx, campoId: string, userId: string, now: Date) {
  const rows = await tx
    .select({ userId: campoMembers.userId })
    .from(campoMembers)
    .where(
      and(
        eq(campoMembers.campoId, campoId),
        eq(campoMembers.role, 'responsable'),
        ne(campoMembers.userId, userId),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

function assertFuture(expiresAt: Date | null, now: Date) {
  if (expiresAt && expiresAt <= now) {
    throw new AppError('invalid_expiry', 400, 'El vencimiento tiene que ser futuro');
  }
}

const lastResponsableError = () =>
  new AppError('last_responsable', 409, 'El campo tiene que tener al menos un responsable');

export async function listMembers(db: Db, campoId: string, now: Date) {
  const rows = await db
    .select({
      userId: users.id,
      nombre: users.nombre,
      email: users.email,
      actividad: users.actividad,
      role: campoMembers.role,
      expiresAt: campoMembers.expiresAt,
      grantedBy: campoMembers.grantedBy,
      createdAt: campoMembers.createdAt,
    })
    .from(campoMembers)
    .innerJoin(users, eq(users.id, campoMembers.userId))
    .where(eq(campoMembers.campoId, campoId))
    .orderBy(asc(campoMembers.createdAt), asc(users.id));
  return rows.map((r) => ({ ...r, expired: r.expiresAt !== null && r.expiresAt <= now }));
}

export async function listPendingInvitations(db: Db, campoId: string, now: Date) {
  return db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      expiresAtAccess: invitations.expiresAtAccess,
      tokenExpiresAt: invitations.tokenExpiresAt,
      createdAt: invitations.createdAt,
    })
    .from(invitations)
    .where(
      and(
        eq(invitations.campoId, campoId),
        isNull(invitations.acceptedAt),
        gt(invitations.tokenExpiresAt, now),
      ),
    )
    .orderBy(asc(invitations.createdAt));
}

export async function updateMember(
  db: Db,
  campoId: string,
  targetUserId: string,
  patch: { role?: Role; expiresAt?: Date | null },
  actor: { id: string },
  now: Date,
) {
  return db.transaction(async (tx) => {
    const campo = await lockCampo(tx, campoId);
    const [current] = await tx
      .select()
      .from(campoMembers)
      .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, targetUserId)));
    if (!current) throw new AppError('not_found', 404, 'Miembro no encontrado');

    const role = patch.role ?? current.role;
    const expiresAt = patch.expiresAt === undefined ? current.expiresAt : patch.expiresAt;
    if (patch.expiresAt !== undefined) assertFuture(expiresAt, now);

    // No se puede bajar ni vencer al último responsable.
    const stillActiveResponsable = role === 'responsable' && (!expiresAt || expiresAt > now);
    if (current.role === 'responsable' && !stillActiveResponsable) {
      if (!(await hasOtherActiveResponsable(tx, campoId, targetUserId, now))) {
        throw lastResponsableError();
      }
    }

    const [row] = await tx
      .update(campoMembers)
      .set({ role, expiresAt, updatedAt: now })
      .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, targetUserId)))
      .returning();
    if (targetUserId !== actor.id) {
      await notify(tx, targetUserId, 'access_updated', {
        campoId,
        campoName: campo.name,
        role,
        expiresAt: expiresAt?.toISOString() ?? null,
      });
    }
    return row!;
  });
}

export async function revokeMember(
  db: Db,
  campoId: string,
  targetUserId: string,
  actor: { id: string },
  now: Date,
) {
  await db.transaction(async (tx) => {
    const campo = await lockCampo(tx, campoId);
    const [current] = await tx
      .select()
      .from(campoMembers)
      .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, targetUserId)));
    if (!current) throw new AppError('not_found', 404, 'Miembro no encontrado');
    if (
      current.role === 'responsable' &&
      !(await hasOtherActiveResponsable(tx, campoId, targetUserId, now))
    ) {
      throw lastResponsableError();
    }
    await tx
      .delete(campoMembers)
      .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, targetUserId)));
    if (targetUserId !== actor.id) {
      await notify(tx, targetUserId, 'access_revoked', { campoId, campoName: campo.name });
    }
  });
}

export type InviteResult =
  | { status: 'member_added' | 'member_updated'; userId: string }
  | {
      status: 'invited';
      invitationId: string;
      /** Token del link de la invitación (la ruta lo muestra solo si no hay email). */
      token: string;
    };

/**
 * Invita por email. Con cuenta: acceso directo (si ya era miembro, actualiza rol y vencimiento) y
 * notificación. Sin cuenta: crea (o renueva) la invitación y encola el email.
 */
export async function inviteMember(
  db: Db,
  jobs: Jobs,
  campoId: string,
  inviter: { id: string; nombre: string },
  input: { email: string; role: Role; expiresAt: Date | null },
  now: Date,
  track?: Track,
): Promise<InviteResult> {
  assertFuture(input.expiresAt, now);
  const email = input.email.trim().toLowerCase();

  let emailJob: { campoName: string; token: string } | null = null;
  let decidedEmail: { campoName: string; userId: string } | null = null;
  const result = await db.transaction(async (tx): Promise<InviteResult> => {
    const campo = await lockCampo(tx, campoId);
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));

    if (user) {
      const [current] = await tx
        .select()
        .from(campoMembers)
        .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, user.id)));
      const stillActiveResponsable =
        input.role === 'responsable' && (!input.expiresAt || input.expiresAt > now);
      if (
        current?.role === 'responsable' &&
        !stillActiveResponsable &&
        !(await hasOtherActiveResponsable(tx, campoId, user.id, now))
      ) {
        throw lastResponsableError();
      }
      await tx
        .insert(campoMembers)
        .values({
          campoId,
          userId: user.id,
          role: input.role,
          expiresAt: input.expiresAt,
          grantedBy: inviter.id,
        })
        .onConflictDoUpdate({
          target: [campoMembers.campoId, campoMembers.userId],
          set: {
            role: input.role,
            expiresAt: input.expiresAt,
            grantedBy: inviter.id,
            updatedAt: now,
          },
        });
      if (user.id !== inviter.id) {
        await notify(tx, user.id, 'access_granted', {
          campoId,
          campoName: campo.name,
          role: input.role,
          expiresAt: input.expiresAt?.toISOString() ?? null,
          invitadoPorNombre: inviter.nombre,
        });
      }
      decidedEmail = { campoName: campo.name, userId: user.id };
      return { status: current ? 'member_updated' : 'member_added', userId: user.id };
    }

    // Sin cuenta: una sola invitación pendiente por (campo, email); se renueva con token nuevo.
    const token = newToken();
    const values = {
      role: input.role,
      expiresAtAccess: input.expiresAt,
      tokenHash: hashToken(token),
      tokenExpiresAt: new Date(now.getTime() + INVITATION_TOKEN_TTL_MS),
      invitedBy: inviter.id,
      updatedAt: now,
    };
    const [pending] = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.campoId, campoId),
          eq(invitations.email, email),
          isNull(invitations.acceptedAt),
        ),
      )
      .for('update');
    let invitationId: string;
    if (pending) {
      await tx.update(invitations).set(values).where(eq(invitations.id, pending.id));
      invitationId = pending.id;
    } else {
      const [created] = await tx
        .insert(invitations)
        .values({ campoId, email, ...values })
        .returning({ id: invitations.id });
      invitationId = created!.id;
    }
    emailJob = { campoName: campo.name, token };
    return { status: 'invited', invitationId, token };
  });

  if (emailJob) {
    const { campoName, token } = emailJob as { campoName: string; token: string };
    await jobs.enqueue('send_email', {
      template: 'invitation',
      to: email,
      data: { campoName, role: input.role, token, invitadoPorNombre: inviter.nombre },
    });
  }
  if (decidedEmail) {
    const { campoName, userId } = decidedEmail as { campoName: string; userId: string };
    await jobs.enqueue('send_email', {
      template: 'access_decided',
      to: email,
      data: {
        campoName,
        campoId,
        decision: 'approve',
        role: input.role,
        ...(input.expiresAt ? { expiresAt: input.expiresAt.toISOString() } : {}),
      },
    });
    // userId = quien recibe el acceso (igual que en access-requests).
    if (track) void track(userId, campoId, 'acceso_aprobado');
  }
  return result;
}

type InvitationRow = typeof invitations.$inferSelect;

/** Crea/actualiza el membership de una invitación y la marca aceptada. */
async function applyInvitation(
  tx: DbOrTx,
  inv: InvitationRow,
  user: { id: string; nombre: string },
  now: Date,
) {
  const campo = await lockCampo(tx, inv.campoId).catch(() => null);
  if (!campo) return null; // campo borrado: la invitación ya no sirve
  const accessExpired = inv.expiresAtAccess !== null && inv.expiresAtAccess <= now;
  if (!accessExpired) {
    const [current] = await tx
      .select()
      .from(campoMembers)
      .where(and(eq(campoMembers.campoId, inv.campoId), eq(campoMembers.userId, user.id)));
    // Si ya era responsable vigente y la invitación lo bajaría, no se baja al último.
    const keepsResponsable = inv.role === 'responsable';
    if (
      current?.role === 'responsable' &&
      !keepsResponsable &&
      !(await hasOtherActiveResponsable(tx, inv.campoId, user.id, now))
    ) {
      throw lastResponsableError();
    }
    await tx
      .insert(campoMembers)
      .values({
        campoId: inv.campoId,
        userId: user.id,
        role: inv.role,
        expiresAt: inv.expiresAtAccess,
        grantedBy: inv.invitedBy,
      })
      .onConflictDoUpdate({
        target: [campoMembers.campoId, campoMembers.userId],
        set: {
          role: inv.role,
          expiresAt: inv.expiresAtAccess,
          grantedBy: inv.invitedBy,
          updatedAt: now,
        },
      });
    await notify(tx, inv.invitedBy, 'invitation_accepted', {
      campoId: inv.campoId,
      campoName: campo.name,
      userId: user.id,
      nombre: user.nombre,
    });
  }
  await tx
    .update(invitations)
    .set({ acceptedAt: now, updatedAt: now })
    .where(eq(invitations.id, inv.id));
  return {
    campoId: inv.campoId,
    campoName: campo.name,
    role: inv.role,
    expiresAt: inv.expiresAtAccess,
  };
}

/** `POST /invitations/accept`: requiere sesión con email verificado y coincidente con la invitación. */
export async function acceptInvitation(
  db: Db,
  user: { id: string; email: string; nombre: string; emailVerifiedAt: Date | null },
  token: string,
  now: Date,
  opts: { requireVerifiedEmail?: boolean } = {},
) {
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(invitations)
      .where(eq(invitations.tokenHash, hashToken(token)))
      .for('update');
    if (!inv || inv.acceptedAt || inv.tokenExpiresAt <= now) {
      throw new AppError('invalid_invitation', 400, 'La invitación no es válida o ya venció');
    }
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new AppError(
        'invitation_email_mismatch',
        403,
        'La invitación es para otro email. Iniciá sesión con la cuenta invitada',
      );
    }
    // Sin email, el link (token secreto que el responsable compartió) es la prueba.
    if ((opts.requireVerifiedEmail ?? true) && !user.emailVerifiedAt) {
      throw new AppError('email_not_verified', 403, 'Verificá tu email para aceptar la invitación');
    }
    const applied = await applyInvitation(tx, inv, user, now);
    if (!applied) {
      throw new AppError('invalid_invitation', 400, 'La invitación no es válida o ya venció');
    }
    if (inv.expiresAtAccess && inv.expiresAtAccess <= now) {
      throw new AppError('invalid_invitation', 400, 'El acceso de la invitación ya venció');
    }
    return applied;
  });
}

/**
 * Para llamar tras el registro (o tras verificar el email): acepta de una vez todas las
 * invitaciones pendientes y vigentes dirigidas al email del usuario. No hace nada si el email
 * no está verificado (si no, cualquiera reclamaría invitaciones ajenas). Devuelve los campos otorgados.
 */
export async function claimPendingInvitations(
  db: Db,
  user: { id: string; email: string; nombre: string; emailVerifiedAt: Date | null },
  now: Date = new Date(),
) {
  if (!user.emailVerifiedAt) return [];
  return db.transaction(async (tx) => {
    const pending = await tx
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.email, user.email.toLowerCase()),
          isNull(invitations.acceptedAt),
          gt(invitations.tokenExpiresAt, now),
        ),
      )
      .orderBy(asc(invitations.createdAt))
      .for('update');
    const granted: Array<{ campoId: string; campoName: string; role: Role }> = [];
    for (const inv of pending) {
      const applied = await applyInvitation(tx, inv, user, now);
      if (applied && !(inv.expiresAtAccess && inv.expiresAtAccess <= now)) {
        granted.push({
          campoId: applied.campoId,
          campoName: applied.campoName,
          role: applied.role,
        });
      }
    }
    return granted;
  });
}
