import { createHash, randomBytes } from 'node:crypto';
import type {
  AccessRequestStatus,
  DecideAccessRequestInput,
  DecideByTokenInput,
} from '@campos/shared/access-requests';
import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { accessRequests, campoMembers, campos, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import type { Jobs } from '../jobs';
import { notify } from '../notifications/notify';
import { isFlagOn } from '../superadmin/flags';
import type { Track } from '../usage/track';

const DAY_MS = 24 * 3600 * 1000;
export const DECISION_TOKEN_TTL_MS = 7 * DAY_MS;
export const EXTENSION_WINDOW_MS = 7 * DAY_MS;
export const DAILY_REQUEST_LIMIT = 20;
export const DEFAULT_LECTOR_DAYS = 30;

export interface Ctx {
  db: Db;
  jobs: Jobs;
  track: Track;
  now: Date;
}

export const hashDecisionToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

type Role = 'lector' | 'editor';

function computeExpiry(now: Date, role: Role, expiresInDays: number | null | undefined) {
  const days =
    expiresInDays === undefined ? (role === 'lector' ? DEFAULT_LECTOR_DAYS : null) : expiresInDays;
  return days === null ? null : new Date(now.getTime() + days * DAY_MS);
}

async function liveCampo(
  db: Db | Parameters<Parameters<Db['transaction']>[0]>[0],
  campoId: string,
) {
  const [c] = await db
    .select({ id: campos.id, name: campos.name, hidden: campos.hidden })
    .from(campos)
    .where(and(eq(campos.id, campoId), isNull(campos.deletedAt)));
  return c ?? null;
}

const requestColumns = {
  id: accessRequests.id,
  campoId: accessRequests.campoId,
  userId: accessRequests.userId,
  message: accessRequests.message,
  status: accessRequests.status,
  decidedAt: accessRequests.decidedAt,
  createdAt: accessRequests.createdAt,
};

export async function createRequest(ctx: Ctx, userId: string, campoId: string, message?: string) {
  const { db, now } = ctx;
  if (!(await isFlagOn(db, 'solicitudes_abiertas'))) {
    throw new AppError(
      'requests_closed',
      403,
      'Las solicitudes de acceso están pausadas por ahora',
    );
  }
  const campo = await liveCampo(db, campoId);
  if (!campo || campo.hidden) throw new AppError('not_found', 404, 'Campo no encontrado');

  const [membership] = await db
    .select({ expiresAt: campoMembers.expiresAt })
    .from(campoMembers)
    .where(
      and(
        eq(campoMembers.campoId, campoId),
        eq(campoMembers.userId, userId),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );
  if (membership) {
    const soon =
      membership.expiresAt !== null &&
      membership.expiresAt.getTime() - now.getTime() <= EXTENSION_WINDOW_MS;
    if (!soon) throw new AppError('already_has_access', 409, 'Ya tenés acceso a este campo');
  }

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(accessRequests)
    .where(
      and(
        eq(accessRequests.userId, userId),
        gt(accessRequests.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  if (n >= DAILY_REQUEST_LIMIT) {
    throw new AppError('rate_limited', 429, 'Llegaste al límite de 20 solicitudes por día');
  }

  const token = randomBytes(32).toString('base64url');
  const [me] = await db
    .select({ nombre: users.nombre, actividad: users.actividad })
    .from(users)
    .where(eq(users.id, userId));

  const emails: Array<{ to: string; data: Record<string, unknown> }> = [];
  const request = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(accessRequests)
      .values({
        campoId,
        userId,
        message: message || null,
        createdAt: now,
        decisionTokenHash: hashDecisionToken(token),
        decisionTokenExpiresAt: new Date(now.getTime() + DECISION_TOKEN_TTL_MS),
      })
      .onConflictDoNothing()
      .returning(requestColumns);
    if (!row) {
      throw new AppError(
        'request_pending',
        409,
        'Ya tenés una solicitud pendiente para este campo',
      );
    }
    const responsables = await tx
      .select({ id: users.id, email: users.email })
      .from(campoMembers)
      .innerJoin(users, eq(users.id, campoMembers.userId))
      .where(
        and(
          eq(campoMembers.campoId, campoId),
          eq(campoMembers.role, 'responsable'),
          or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
        ),
      );
    for (const r of responsables) {
      await notify(tx, r.id, 'access_requested', {
        requestId: row.id,
        campoId,
        campoName: campo.name,
        solicitanteId: userId,
        solicitanteNombre: me?.nombre,
        solicitanteActividad: me?.actividad,
        mensaje: message ?? null,
      });
      emails.push({
        to: r.email,
        data: {
          campoName: campo.name,
          solicitanteNombre: me?.nombre,
          solicitanteActividad: me?.actividad,
          mensaje: message ?? null,
          token,
        },
      });
    }
    return row;
  });

  for (const e of emails) {
    await ctx.jobs.enqueue('send_email', { template: 'access_requested', to: e.to, data: e.data });
  }
  void ctx.track(userId, campoId, 'acceso_solicitado');
  return request;
}

export async function listRequests(db: Db, campoId: string, status: AccessRequestStatus) {
  return db
    .select({
      ...requestColumns,
      solicitante: {
        id: users.id,
        nombre: users.nombre,
        actividad: users.actividad,
        empresa: users.empresa,
      },
    })
    .from(accessRequests)
    .innerJoin(users, eq(users.id, accessRequests.userId))
    .where(and(eq(accessRequests.campoId, campoId), eq(accessRequests.status, status)))
    .orderBy(desc(accessRequests.createdAt));
}

export async function getRequestCampoId(db: Db, requestId: string) {
  const [r] = await db
    .select({ campoId: accessRequests.campoId })
    .from(accessRequests)
    .where(eq(accessRequests.id, requestId));
  return r?.campoId ?? null;
}

export async function cancelRequest(db: Db, userId: string, requestId: string) {
  const [r] = await db
    .select({ userId: accessRequests.userId, status: accessRequests.status })
    .from(accessRequests)
    .where(eq(accessRequests.id, requestId));
  if (!r || r.userId !== userId) throw new AppError('not_found', 404, 'Solicitud no encontrada');
  const updated = await db
    .update(accessRequests)
    .set({ status: 'cancelled' })
    .where(and(eq(accessRequests.id, requestId), eq(accessRequests.status, 'pending')))
    .returning({ id: accessRequests.id });
  if (updated.length === 0) {
    throw new AppError('not_pending', 409, 'La solicitud ya no está pendiente');
  }
  return { id: requestId, status: 'cancelled' as const };
}

interface DecideParams {
  requestId: string;
  decision: 'approve' | 'reject';
  role: Role;
  expiresInDays: number | null | undefined;
  /** Responsable que decide; null si viene del token del email. */
  deciderId: string | null;
  /** Desde el email: no se baja el rol de quien ya es editor. */
  keepHigherRole: boolean;
  /** Anula el token (decisión por token: un solo uso). */
  consumeToken: boolean;
}

async function applyDecision(ctx: Ctx, p: DecideParams) {
  const { db, now } = ctx;
  let email: { to: string; data: Record<string, unknown> } | undefined;
  let result: { id: string; status: 'approved' | 'rejected'; role?: Role; expiresAt?: Date | null };
  let granted: { userId: string; campoId: string } | undefined;

  await db.transaction(async (tx) => {
    const [req] = await tx
      .select({
        id: accessRequests.id,
        campoId: accessRequests.campoId,
        userId: accessRequests.userId,
        status: accessRequests.status,
      })
      .from(accessRequests)
      .where(eq(accessRequests.id, p.requestId))
      .for('update');
    if (!req) throw new AppError('not_found', 404, 'Solicitud no encontrada');
    if (req.status !== 'pending') {
      throw new AppError('not_pending', 409, 'La solicitud ya fue decidida o cancelada');
    }
    const campo = await liveCampo(tx, req.campoId);
    if (!campo) throw new AppError('not_found', 404, 'Campo no encontrado');

    const status = p.decision === 'approve' ? 'approved' : 'rejected';
    await tx
      .update(accessRequests)
      .set({
        status,
        decidedBy: p.deciderId,
        decidedAt: now,
        ...(p.consumeToken ? { decisionTokenHash: null } : {}),
      })
      .where(eq(accessRequests.id, req.id));

    let role: Role | undefined;
    let expiresAt: Date | null | undefined;
    if (p.decision === 'approve') {
      const [existing] = await tx
        .select({ role: campoMembers.role })
        .from(campoMembers)
        .where(and(eq(campoMembers.campoId, req.campoId), eq(campoMembers.userId, req.userId)));
      role = p.role;
      expiresAt = computeExpiry(now, p.role, p.expiresInDays);
      if (existing?.role === 'responsable') {
        // Un responsable nunca se degrada por una solicitud: se deja su fila como está.
        role = undefined;
        expiresAt = undefined;
      } else {
        if (p.keepHigherRole && existing?.role === 'editor') role = 'editor';
        await tx
          .insert(campoMembers)
          .values({
            campoId: req.campoId,
            userId: req.userId,
            role,
            expiresAt,
            grantedBy: p.deciderId,
          })
          .onConflictDoUpdate({
            target: [campoMembers.campoId, campoMembers.userId],
            set: { role, expiresAt, grantedBy: p.deciderId },
          });
        granted = { userId: req.userId, campoId: req.campoId };
      }
    }

    const [solicitante] = await tx
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, req.userId));
    await notify(tx, req.userId, 'access_decided', {
      requestId: req.id,
      campoId: req.campoId,
      campoName: campo.name,
      decision: p.decision,
      role: role ?? null,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
    });
    if (solicitante) {
      email = {
        to: solicitante.email,
        data: {
          campoName: campo.name,
          campoId: req.campoId,
          decision: p.decision,
          ...(role ? { role } : {}),
          ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
        },
      };
    }
    result = { id: req.id, status, role, expiresAt };
  });

  if (email) {
    await ctx.jobs.enqueue('send_email', { template: 'access_decided', ...email });
  }
  if (granted) void ctx.track(granted.userId, granted.campoId, 'acceso_aprobado');
  return result!;
}

export function decideRequest(
  ctx: Ctx,
  deciderId: string,
  requestId: string,
  input: DecideAccessRequestInput,
) {
  return applyDecision(ctx, {
    requestId,
    decision: input.decision,
    role: input.role,
    expiresInDays: input.expiresInDays,
    deciderId,
    keepHigherRole: false,
    consumeToken: false,
  });
}

/** Solicitud pendiente a partir del token (sin consumirlo). 400 si no existe o venció; 409 si ya no está pendiente. */
async function resolveToken(ctx: Ctx, token: string) {
  const [req] = await ctx.db
    .select({
      id: accessRequests.id,
      campoId: accessRequests.campoId,
      userId: accessRequests.userId,
      message: accessRequests.message,
      status: accessRequests.status,
      expiresAt: accessRequests.decisionTokenExpiresAt,
    })
    .from(accessRequests)
    .where(eq(accessRequests.decisionTokenHash, hashDecisionToken(token)));
  if (!req?.expiresAt || req.expiresAt.getTime() <= ctx.now.getTime()) {
    throw new AppError('invalid_token', 400, 'El enlace no es válido o venció');
  }
  if (req.status !== 'pending') {
    throw new AppError('not_pending', 409, 'La solicitud ya fue decidida o cancelada');
  }
  return req;
}

export async function previewByToken(ctx: Ctx, token: string) {
  const req = await resolveToken(ctx, token);
  const [row] = await ctx.db
    .select({
      nombre: users.nombre,
      actividad: users.actividad,
      empresa: users.empresa,
      campoId: campos.id,
      campoName: campos.name,
    })
    .from(users)
    .innerJoin(campos, and(eq(campos.id, req.campoId), isNull(campos.deletedAt)))
    .where(eq(users.id, req.userId));
  if (!row) throw new AppError('invalid_token', 400, 'El enlace no es válido o venció');
  return {
    solicitante: { nombre: row.nombre, actividad: row.actividad, empresa: row.empresa },
    campo: { id: row.campoId, name: row.campoName },
    message: req.message,
    expiresAt: req.expiresAt,
  };
}

export async function decideByToken(ctx: Ctx, input: DecideByTokenInput) {
  const req = await resolveToken(ctx, input.token);
  return applyDecision(ctx, {
    requestId: req.id,
    decision: input.decision,
    role: 'lector',
    expiresInDays: input.decision === 'approve' ? input.expiresInDays : undefined,
    deciderId: null,
    keepHigherRole: true,
    consumeToken: true,
  });
}
