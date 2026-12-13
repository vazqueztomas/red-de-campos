import type { RegisterInput, UpdateMeInput } from '@campos/shared/auth';
import { isDemoEmail } from '@campos/shared/demo';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { consents, emailTokens, sessions, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { emailEnabled } from '../mailer';
import { claimPendingInvitations } from '../members/service';
import { isFlagOn } from '../superadmin/flags';
import { burnPasswordCheck, hashPassword, verifyPassword } from './password';
import { createSession } from './session';
import { consumeEmailToken, createEmailToken } from './tokens';

/** Forma pública del usuario (nunca incluye password_hash). */
export async function toMe(app: FastifyInstance, user: AuthUserLike) {
  const [consent] = await app.db
    .select({ aggregateDataOk: consents.aggregateDataOk })
    .from(consents)
    .where(eq(consents.userId, user.id))
    .orderBy(desc(consents.acceptedAt), desc(consents.createdAt))
    .limit(1);
  return {
    id: user.id,
    email: user.email,
    nombre: user.nombre,
    telefono: user.telefono,
    actividad: user.actividad,
    empresa: user.empresa,
    isAdmin: user.isAdmin,
    emailVerified: user.emailVerifiedAt !== null,
    aggregateDataOk: consent?.aggregateDataOk ?? false,
  };
}

type AuthUserLike = Omit<typeof users.$inferSelect, 'passwordHash'>;

const isUniqueViolation = (err: unknown) =>
  (err as { code?: string; cause?: { code?: string } })?.code === '23505' ||
  (err as { cause?: { code?: string } })?.cause?.code === '23505';

export async function registerUser(
  app: FastifyInstance,
  input: RegisterInput,
  meta: { userAgent?: string | null },
) {
  const now = app.clock.now();
  // El dominio de las cuentas demo está reservado: nadie puede registrarse con él.
  if (isDemoEmail(input.email)) {
    throw new AppError('email_reserved', 400, 'Ese email no se puede usar');
  }
  if (!(await isFlagOn(app.db, 'registro_abierto'))) {
    throw new AppError(
      'registration_closed',
      403,
      'El registro de cuentas nuevas está cerrado por ahora',
    );
  }
  const [existing] = await app.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email));
  if (existing) throw new AppError('email_taken', 409, 'Ya existe una cuenta con ese email');

  const passwordHash = await hashPassword(input.password);
  try {
    const { user, session, verifyToken } = await app.db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          email: input.email,
          passwordHash,
          nombre: input.nombre,
          actividad: input.actividad,
        })
        .returning();
      await tx.insert(consents).values({
        userId: user!.id,
        termsVersion: app.config.TERMS_VERSION,
        aggregateDataOk: input.aggregateDataOk,
        acceptedAt: now,
      });
      const session = await createSession(tx, user!.id, { now, userAgent: meta.userAgent });
      const verifyToken = await createEmailToken(tx, user!.id, 'verify_email', now);
      return { user: user!, session, verifyToken };
    });
    if (emailEnabled(app.config)) {
      await app.jobs.enqueue('send_email', {
        template: 'verify_email',
        to: user.email,
        data: { nombre: user.nombre, token: verifyToken },
      });
    }
    // Solo reclama si la cuenta ya queda verificada (hoy el registro no verifica: no-op defensivo).
    if (user.emailVerifiedAt) await claimPendingInvitations(app.db, user, now);
    return { user, session };
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError('email_taken', 409, 'Ya existe una cuenta con ese email');
    }
    throw err;
  }
}

/** Login: mismo error si el email no existe o la contraseña es incorrecta. */
export async function loginUser(
  app: FastifyInstance,
  input: { email: string; password: string },
  meta: { userAgent?: string | null },
) {
  const [user] = await app.db.select().from(users).where(eq(users.email, input.email));
  let ok = false;
  // Las cuentas demo no aceptan login con contraseña (solo se entra por /v1/demo/enter).
  if (user && !isDemoEmail(user.email))
    ok = await verifyPassword(user.passwordHash, input.password);
  else await burnPasswordCheck(input.password);
  if (!user || !ok)
    throw new AppError('invalid_credentials', 401, 'Email o contraseña incorrectos');
  // Recién con la contraseña correcta se dice que está suspendida (no revela qué cuentas existen).
  if (user.suspendedAt) throw new AppError('account_suspended', 403, 'Esta cuenta está suspendida');
  const session = await createSession(app.db, user.id, {
    now: app.clock.now(),
    userAgent: meta.userAgent,
  });
  return { user, session };
}

export async function updateMe(app: FastifyInstance, userId: string, input: UpdateMeInput) {
  const { aggregateDataOk, ...profile } = input;
  return app.db.transaction(async (tx) => {
    if (aggregateDataOk !== undefined) {
      const [latest] = await tx
        .select({ aggregateDataOk: consents.aggregateDataOk })
        .from(consents)
        .where(eq(consents.userId, userId))
        .orderBy(desc(consents.acceptedAt), desc(consents.createdAt))
        .limit(1);
      if (latest?.aggregateDataOk !== aggregateDataOk) {
        await tx.insert(consents).values({
          userId,
          termsVersion: app.config.TERMS_VERSION,
          aggregateDataOk,
          acceptedAt: app.clock.now(),
        });
      }
    }
    const [user] = await tx
      .update(users)
      .set({ ...profile, updatedAt: app.clock.now() })
      .where(eq(users.id, userId))
      .returning();
    return user!;
  });
}

const invalidToken = () => new AppError('invalid_token', 400, 'El enlace es inválido o venció');

async function enqueueTokenEmail(
  app: FastifyInstance,
  template: 'verify_email' | 'reset_password',
  user: { email: string; nombre: string },
  token: string,
) {
  await app.jobs.enqueue('send_email', {
    template,
    to: user.email,
    data: { nombre: user.nombre, token },
  });
}

export async function verifyEmail(app: FastifyInstance, token: string) {
  const now = app.clock.now();
  const verified = await app.db.transaction(async (tx) => {
    const userId = await consumeEmailToken(tx, token, 'verify_email', now);
    if (!userId) throw invalidToken();
    const [row] = await tx
      .update(users)
      .set({ emailVerifiedAt: now, updatedAt: now })
      .where(and(eq(users.id, userId), isNull(users.emailVerifiedAt)))
      .returning();
    return row ?? null;
  });
  // Recién verificada: acepta las invitaciones pendientes dirigidas a este email.
  if (verified) await claimPendingInvitations(app.db, verified, now);
}

/** Reenvía el email de verificación (invalida los tokens anteriores). No-op si ya está verificado. */
export async function resendVerification(app: FastifyInstance, userId: string) {
  const now = app.clock.now();
  const [user] = await app.db.select().from(users).where(eq(users.id, userId));
  if (!user || user.emailVerifiedAt) return;
  const token = await app.db.transaction(async (tx) => {
    await tx
      .update(emailTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(emailTokens.userId, userId),
          eq(emailTokens.type, 'verify_email'),
          isNull(emailTokens.usedAt),
        ),
      );
    return createEmailToken(tx, userId, 'verify_email', now);
  });
  await enqueueTokenEmail(app, 'verify_email', user, token);
}

/** No revela si la cuenta existe: siempre termina sin error. */
export async function forgotPassword(app: FastifyInstance, email: string) {
  const [user] = await app.db.select().from(users).where(eq(users.email, email));
  if (!user || isDemoEmail(user.email)) return;
  const token = await createEmailToken(app.db, user.id, 'reset_password', app.clock.now());
  await enqueueTokenEmail(app, 'reset_password', user, token);
}

/** Cambia la contraseña, invalida todas las sesiones y los demás tokens de reset del usuario. */
export async function resetPassword(app: FastifyInstance, token: string, password: string) {
  const now = app.clock.now();
  await app.db.transaction(async (tx) => {
    const userId = await consumeEmailToken(tx, token, 'reset_password', now);
    if (!userId) throw invalidToken();
    await tx
      .update(users)
      .set({ passwordHash: await hashPassword(password), updatedAt: now })
      .where(eq(users.id, userId));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx
      .update(emailTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(emailTokens.userId, userId),
          eq(emailTokens.type, 'reset_password'),
          isNull(emailTokens.usedAt),
        ),
      );
  });
}
