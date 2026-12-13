import type { RegisterInput, UpdateMeInput } from '@campos/shared/auth';
import { desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { consents, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { burnPasswordCheck, hashPassword, verifyPassword } from './password';
import { createSession } from './session';
import { createEmailToken } from './tokens';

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
    await app.jobs.enqueue('send_email', {
      template: 'verify_email',
      to: user.email,
      data: { nombre: user.nombre, token: verifyToken },
    });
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
  const ok = user
    ? await verifyPassword(user.passwordHash, input.password)
    : (await burnPasswordCheck(input.password), false);
  if (!user || !ok)
    throw new AppError('invalid_credentials', 401, 'Email o contraseña incorrectos');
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
