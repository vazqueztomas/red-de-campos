import argon2 from 'argon2';

const OPTS = { type: argon2.argon2id } as const;

export const hashPassword = (password: string) => argon2.hash(password, OPTS);

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummy: Promise<string> | undefined;
/** Gasta el mismo tiempo que un login real cuando el email no existe (evita enumerar cuentas). */
export async function burnPasswordCheck(password: string) {
  dummy ??= hashPassword('dummy-password-for-timing');
  await verifyPassword(await dummy, password);
}
