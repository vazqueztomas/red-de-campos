import type { RegisterInput } from '@campos/shared/auth';
import { desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { consents, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { hashPassword } from './password';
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
