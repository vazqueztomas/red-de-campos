import { createHash, randomBytes } from 'node:crypto';
import { isDemoEmail } from '@campos/shared/demo';
import type {
  InviteLinkItem,
  InviteLinkPreview,
  InviteLinkStatus,
} from '@campos/shared/invite-links';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { campoMembers, campos, inviteLinks, inviteLinkUses, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { Role } from '../access/authorize';
import { getCampoRow } from '../campos/queries';
import { isDemoCampo } from '../demo/scope';
import { notify } from '../notifications/notify';

const DAY_MS = 24 * 3600 * 1000;
/** 18 bytes = 144 bits: imposible de adivinar y corto para un mensaje de WhatsApp (24 caracteres). */
const newToken = () => randomBytes(18).toString('base64url');
export const hashInviteToken = (t: string) => createHash('sha256').update(t).digest('hex');

const RANK: Record<Role, number> = { lector: 1, editor: 2, responsable: 3 };

type LinkRow = typeof inviteLinks.$inferSelect;

export function linkState(link: LinkRow, now: Date): Exclude<InviteLinkStatus, 'not_found'> {
  if (link.revokedAt) return 'revoked';
  if (link.usesCount >= link.maxUses) return 'used';
  if (link.expiresAt <= now) return 'expired';
  return 'valid';
}

export const inviteUrl = (webOrigin: string, token: string) =>
  `${webOrigin.replace(/\/$/, '')}/i/${token}`;

export async function createInviteLink(
  db: Db,
  campoId: string,
  creator: { id: string },
  input: {
    role: Role;
    accessDays: number | null;
    maxUses: number;
    validDays: number;
    label?: string | undefined;
  },
  now: Date,
) {
  const token = newToken();
  const [row] = await db
    .insert(inviteLinks)
    .values({
      campoId,
      role: input.role,
      accessDays: input.accessDays,
      maxUses: input.maxUses,
      label: input.label ? input.label : null,
      tokenHash: hashInviteToken(token),
      expiresAt: new Date(now.getTime() + input.validDays * DAY_MS),
      createdBy: creator.id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return { link: row!, token };
}

/** Links del campo (los últimos 50) con quiénes entraron con cada uno. */
export async function listInviteLinks(
  db: Db,
  campoId: string,
  now: Date,
): Promise<InviteLinkItem[]> {
  const rows = await db
    .select()
    .from(inviteLinks)
    .where(eq(inviteLinks.campoId, campoId))
    .orderBy(desc(inviteLinks.createdAt))
    .limit(50);
  const ids = rows.map((r) => r.id);
  const uses = ids.length
    ? await db
        .select({
          inviteLinkId: inviteLinkUses.inviteLinkId,
          userId: inviteLinkUses.userId,
          role: inviteLinkUses.role,
          createdAt: inviteLinkUses.createdAt,
          nombre: users.nombre,
        })
        .from(inviteLinkUses)
        .innerJoin(users, eq(users.id, inviteLinkUses.userId))
        .where(inArray(inviteLinkUses.inviteLinkId, ids))
    : [];
  return rows.map((r) => {
    const state = linkState(r, now);
    return {
      id: r.id,
      role: r.role,
      accessDays: r.accessDays,
      label: r.label,
      expiresAt: r.expiresAt.toISOString(),
      maxUses: r.maxUses,
      usesCount: r.usesCount,
      revokedAt: r.revokedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      state: state === 'valid' ? 'active' : state,
      uses: uses
        .filter((u) => u.inviteLinkId === r.id)
        .map((u) => ({
          userId: u.userId,
          nombre: u.nombre,
          role: u.role,
          createdAt: u.createdAt.toISOString(),
        })),
    };
  });
}

async function getOwnLink(db: DbOrTx, campoId: string, linkId: string) {
  const [row] = await db
    .select()
    .from(inviteLinks)
    .where(and(eq(inviteLinks.id, linkId), eq(inviteLinks.campoId, campoId)));
  if (!row) throw new AppError('not_found', 404, 'Link no encontrado');
  return row;
}

export async function revokeInviteLink(db: Db, campoId: string, linkId: string, now: Date) {
  const row = await getOwnLink(db, campoId, linkId);
  if (!row.revokedAt) {
    await db
      .update(inviteLinks)
      .set({ revokedAt: now, updatedAt: now })
      .where(eq(inviteLinks.id, linkId));
  }
}

/**
 * "Volver a enviar": como el token solo se guarda hasheado, se genera uno nuevo (el link viejo
 * deja de andar) y el vencimiento arranca de nuevo con la misma duración. Un link revocado o ya
 * usado no se renueva: se crea otro.
 */
export async function renewInviteLink(db: Db, campoId: string, linkId: string, now: Date) {
  const row = await getOwnLink(db, campoId, linkId);
  const state = linkState(row, now);
  if (state === 'revoked' || state === 'used') {
    throw new AppError('invite_link_closed', 409, 'Este link ya no se puede volver a enviar');
  }
  const validMs = Math.max(DAY_MS, row.expiresAt.getTime() - row.createdAt.getTime());
  const token = newToken();
  const [updated] = await db
    .update(inviteLinks)
    .set({
      tokenHash: hashInviteToken(token),
      expiresAt: new Date(now.getTime() + validMs),
      createdAt: now,
      updatedAt: now,
    })
    .where(eq(inviteLinks.id, linkId))
    .returning();
  return { link: updated!, token };
}

async function findByToken(db: DbOrTx, token: string, forUpdate = false) {
  const q = db
    .select()
    .from(inviteLinks)
    .where(eq(inviteLinks.tokenHash, hashInviteToken(token)));
  const [row] = forUpdate ? await q.for('update') : await q;
  return row ?? null;
}

async function activeRole(db: DbOrTx, campoId: string, userId: string, now: Date) {
  const [m] = await db
    .select()
    .from(campoMembers)
    .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, userId)));
  return { active: m && (!m.expiresAt || m.expiresAt > now) ? m.role : null };
}

/**
 * Lo que ve quien abre el link (sin sesión también). Nunca devuelve la ubicación: solo nombre,
 * localidad y provincia/partido, que ya son públicos en la búsqueda.
 */
export async function previewInviteLink(
  db: Db,
  token: string,
  viewer: { id: string; email: string } | null,
  now: Date,
): Promise<InviteLinkPreview> {
  const link = await findByToken(db, token);
  if (!link) return { status: 'not_found' };
  const campo = await getCampoRow(db, link.campoId);
  if (!campo || campo.deletedAt) return { status: 'not_found' };
  // Un link de un campo demo no sirve a usuarios reales (y al revés).
  if (viewer && (await isDemoCampo(db, link.campoId)) !== isDemoEmail(viewer.email)) {
    return { status: 'not_found' };
  }
  const [inviter] = await db
    .select({ nombre: users.nombre })
    .from(users)
    .where(eq(users.id, link.createdBy));
  let status: InviteLinkStatus = linkState(link, now);
  let alreadyMember = false;
  if (viewer) {
    const { active } = await activeRole(db, link.campoId, viewer.id, now);
    alreadyMember = active !== null && RANK[active] >= RANK[link.role];
    // Quien ya usó este link lo puede volver a abrir sin que figure "ya usado".
    if (status === 'used' || status === 'expired') {
      const [use] = await db
        .select({ userId: inviteLinkUses.userId })
        .from(inviteLinkUses)
        .where(and(eq(inviteLinkUses.inviteLinkId, link.id), eq(inviteLinkUses.userId, viewer.id)));
      if (use && alreadyMember) status = 'valid';
    }
  }
  return {
    status,
    campo: {
      name: campo.name,
      localidad: campo.localidad,
      area1Name: campo.area1Name ?? null,
      area2Name: campo.area2Name ?? null,
    },
    invitadoPorNombre: inviter?.nombre ?? '',
    role: link.role,
    accessDays: link.accessDays,
    alreadyMember,
    ...(alreadyMember ? { campoId: link.campoId } : {}),
  };
}

const closedError = (state: Exclude<InviteLinkStatus, 'valid' | 'not_found'>) => {
  const msg = {
    expired: 'Este link venció. Pedile uno nuevo a quien te invitó',
    used: 'Este link ya se usó. Pedile uno nuevo a quien te invitó',
    revoked: 'Este link fue anulado. Pedile uno nuevo a quien te invitó',
  }[state];
  return new AppError(`invite_link_${state}`, 410, msg);
};

/**
 * Entra al campo con el link. Idempotente para quien ya lo usó. Nunca baja de rol a alguien que
 * ya tiene más permisos. Deja registro en `invite_link_uses` (auditoría) y avisa a quien invitó.
 */
export async function acceptInviteLink(
  db: Db,
  token: string,
  user: { id: string; email: string; nombre: string },
  now: Date,
) {
  return db.transaction(async (tx) => {
    const link = await findByToken(tx, token, true);
    if (!link) throw new AppError('invite_link_not_found', 404, 'No encontramos esta invitación');
    const [campo] = await tx
      .select({ id: campos.id, name: campos.name })
      .from(campos)
      .where(and(eq(campos.id, link.campoId), isNull(campos.deletedAt)))
      .for('update');
    if (!campo) throw new AppError('invite_link_not_found', 404, 'No encontramos esta invitación');
    if ((await isDemoCampo(tx, link.campoId)) !== isDemoEmail(user.email)) {
      throw new AppError('invite_link_not_found', 404, 'No encontramos esta invitación');
    }

    const [prevUse] = await tx
      .select()
      .from(inviteLinkUses)
      .where(and(eq(inviteLinkUses.inviteLinkId, link.id), eq(inviteLinkUses.userId, user.id)));
    const { active } = await activeRole(tx, link.campoId, user.id, now);
    const result = (role: Role, joined: boolean) => ({
      campoId: campo.id,
      campoName: campo.name,
      role,
      joined,
    });

    // Ya tiene igual o más permiso: no se toca nada ni se gasta el link.
    if (active && RANK[active] >= RANK[link.role]) return result(active, false);
    // Ya entró con este link y después le sacaron el acceso: el link no sirve para volver.
    if (prevUse) {
      if (active) return result(active, false);
      throw closedError('used');
    }

    const state = linkState(link, now);
    if (state !== 'valid') throw closedError(state);

    const expiresAt = link.accessDays ? new Date(now.getTime() + link.accessDays * DAY_MS) : null;
    await tx
      .insert(campoMembers)
      .values({
        campoId: link.campoId,
        userId: user.id,
        role: link.role,
        expiresAt,
        grantedBy: link.createdBy,
      })
      .onConflictDoUpdate({
        target: [campoMembers.campoId, campoMembers.userId],
        set: { role: link.role, expiresAt, grantedBy: link.createdBy, updatedAt: now },
      });
    await tx
      .insert(inviteLinkUses)
      .values({ inviteLinkId: link.id, userId: user.id, role: link.role, createdAt: now });
    await tx
      .update(inviteLinks)
      .set({ usesCount: link.usesCount + 1, updatedAt: now })
      .where(eq(inviteLinks.id, link.id));
    if (link.createdBy !== user.id) {
      await notify(tx, link.createdBy, 'invitation_accepted', {
        campoId: link.campoId,
        campoName: campo.name,
        userId: user.id,
        nombre: user.nombre,
      });
    }
    return result(link.role, true);
  });
}
