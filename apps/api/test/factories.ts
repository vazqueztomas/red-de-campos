import argon2 from 'argon2';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { campoMembers, users } from '../src/db/schema';

type User = typeof users.$inferSelect;

export const TEST_PASSWORD = 'password-de-prueba-123';

// Hash liviano (argon2id con costo mínimo): igual empieza con $argon2id$ y verifica con cualquier costo.
let cachedHash: Promise<string> | undefined;
function hashPassword(pw: string) {
  const hash = () =>
    argon2.hash(pw, { type: argon2.argon2id, memoryCost: 1024, timeCost: 1, parallelism: 1 });
  if (pw !== TEST_PASSWORD) return hash();
  cachedHash ??= hash();
  return cachedHash;
}

let seq = 0;

export interface CreateUserOptions {
  /** Por defecto true: con `email_verified_at` seteado. */
  verified?: boolean;
  isAdmin?: boolean;
  email?: string;
  nombre?: string;
  actividad?: User['actividad'];
  password?: string;
}

export type TestUser = User & { password: string };

export async function createUser(
  app: FastifyInstance,
  opts: CreateUserOptions = {},
): Promise<TestUser> {
  const password = opts.password ?? TEST_PASSWORD;
  const n = ++seq;
  const [row] = await app.db
    .insert(users)
    .values({
      email: (opts.email ?? `user${n}@test.com`).toLowerCase(),
      passwordHash: await hashPassword(password),
      nombre: opts.nombre ?? `Usuario ${n}`,
      actividad: opts.actividad ?? 'otro',
      isAdmin: opts.isAdmin ?? false,
      emailVerifiedAt: (opts.verified ?? true) ? app.clock.now() : null,
    })
    .returning();
  return { ...row!, password };
}

export async function addMember(
  app: FastifyInstance,
  campo: { id: string },
  user: { id: string },
  role: 'responsable' | 'editor' | 'lector',
  expiresAt: Date | null = null,
) {
  await app.db
    .insert(campoMembers)
    .values({ campoId: campo.id, userId: user.id, role, expiresAt })
    .onConflictDoUpdate({
      target: [campoMembers.campoId, campoMembers.userId],
      set: { role, expiresAt },
    });
}

export type TestInjectOptions = InjectOptions & {
  /** Cookie de sesión ya armada (`sid=...`), p. ej. la que devuelve `loginAs`. */
  cookie?: string;
};

/** `app.inject` que agrega el header CSRF y la cookie de sesión. */
export function inject(
  app: FastifyInstance,
  opts: TestInjectOptions,
): Promise<LightMyRequestResponse> {
  const { cookie, headers, ...rest } = opts;
  return app.inject({
    ...rest,
    headers: {
      'x-requested-with': 'campos',
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
  });
}
