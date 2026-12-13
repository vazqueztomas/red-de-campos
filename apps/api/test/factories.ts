import { CreateCampoInput, type CreateCampoInputRaw } from '@campos/shared/campos';
import argon2 from 'argon2';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { adminAreas, campoMembers, countries, users } from '../src/db/schema';
import { createSession, SESSION_COOKIE } from '../src/modules/auth/session';
import type { CampoRow } from '../src/modules/campos/queries';
import { createCampo as createCampoService } from '../src/modules/campos/service';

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
let campoSeq = 0;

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

// IDs fijos para que los tests puedan referenciarlos.
export const GEO = {
  AR: 'AR',
  buenosAires: '11111111-1111-4111-8111-111111111111',
  pergamino: '22222222-2222-4222-8222-222222222222',
  cordoba: '33333333-3333-4333-8333-333333333333',
  cordobaCapital: '44444444-4444-4444-8444-444444444444',
} as const;

/** Inserta (idempotente) el país AR y dos provincias con un partido cada una. */
export async function ensureGeo(app: FastifyInstance) {
  await app.db
    .insert(countries)
    .values([
      { code: 'AR', name: 'Argentina', campaignStartMonth: 7 },
      { code: 'UY', name: 'Uruguay', campaignStartMonth: 7 },
    ])
    .onConflictDoNothing();
  await app.db
    .insert(adminAreas)
    .values([
      { id: GEO.buenosAires, countryCode: 'AR', level: 1, name: 'Buenos Aires' },
      { id: GEO.cordoba, countryCode: 'AR', level: 1, name: 'Córdoba' },
    ])
    .onConflictDoNothing();
  await app.db
    .insert(adminAreas)
    .values([
      {
        id: GEO.pergamino,
        countryCode: 'AR',
        level: 2,
        parentId: GEO.buenosAires,
        name: 'Pergamino',
      },
      {
        id: GEO.cordobaCapital,
        countryCode: 'AR',
        level: 2,
        parentId: GEO.cordoba,
        name: 'Capital',
      },
    ])
    .onConflictDoNothing();
  return GEO;
}

/** Crea una sesión directo en la DB y devuelve la cookie lista para `inject({ cookie })`. */
export async function loginAs(app: FastifyInstance, user: { id: string }): Promise<string> {
  const { token } = await createSession(app.db, user.id, { now: app.clock.now() });
  return `${SESSION_COOKIE}=${token}`;
}

/**
 * Crea un campo con el MISMO service que `POST /v1/campos` (lote default + responsable + ubicación
 * pública). Devuelve la fila serializable (`CampoRow`: `location`/`locationPublic` como GeoJSON).
 */
export async function createCampo(
  app: FastifyInstance,
  owner: { id: string; emailVerifiedAt: Date | null },
  overrides: Partial<CreateCampoInputRaw> = {},
  rng?: () => number,
): Promise<CampoRow> {
  const geo = await ensureGeo(app);
  campoSeq += 1;
  const input = CreateCampoInput.parse({
    name: `Campo de prueba ${campoSeq}`,
    countryCode: 'AR',
    area1Id: geo.buenosAires,
    area2Id: geo.pergamino,
    localidad: 'Pergamino',
    location: { lat: -33.89, lng: -60.57 },
    superficieHa: 250,
    ...overrides,
  });
  return createCampoService(app.db, owner, input, rng);
}
