import { randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { emailTokens } from '../../db/schema';
import { hashToken } from './session';

export type EmailTokenType = 'verify_email' | 'reset_password';

export const EMAIL_TOKEN_TTL_MS: Record<EmailTokenType, number> = {
  verify_email: 7 * 24 * 3600 * 1000,
  reset_password: 3600 * 1000,
};

/** Crea un token aleatorio de 32 bytes; en la DB queda solo sha256(token). Devuelve el token en claro. */
export async function createEmailToken(
  db: DbOrTx,
  userId: string,
  type: EmailTokenType,
  now: Date,
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.insert(emailTokens).values({
    userId,
    type,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + EMAIL_TOKEN_TTL_MS[type]),
  });
  return token;
}

/**
 * Consume el token (un solo uso) de forma atómica. Devuelve el userId, o null si no existe,
 * es de otro tipo, ya se usó o venció.
 */
export async function consumeEmailToken(
  db: DbOrTx,
  token: string,
  type: EmailTokenType,
  now: Date,
): Promise<string | null> {
  const [row] = await db
    .update(emailTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(emailTokens.tokenHash, hashToken(token)),
        eq(emailTokens.type, type),
        isNull(emailTokens.usedAt),
        gt(emailTokens.expiresAt, now),
      ),
    )
    .returning({ userId: emailTokens.userId });
  return row?.userId ?? null;
}
