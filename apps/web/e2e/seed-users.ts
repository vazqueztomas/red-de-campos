/**
 * ÚNICO lugar con las credenciales de seed que usan los tests e2e (usuarios de desarrollo, no reales).
 * Deben coincidir con `apps/api/src/db/seed.ts` (tarea 7.3). Si el seed cambia, se cambia SOLO acá.
 * Valores provisorios: al integrar la Ola 1, verificar contra el seed real.
 */
export const SEED_PASSWORD = 'campos-dev-2026';

export const SEED_USERS = {
  responsable: { email: 'responsable@campos.test', password: SEED_PASSWORD },
  muestreador: { email: 'muestreador@campos.test', password: SEED_PASSWORD },
  admin: { email: 'admin@campos.test', password: SEED_PASSWORD },
} as const;

export type SeedRole = keyof typeof SEED_USERS;
