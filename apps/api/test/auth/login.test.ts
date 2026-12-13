import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sessions } from '../../src/db/schema';
import { createUser, inject, TEST_PASSWORD } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
let ipSeq = 0;
let ip = '';

beforeAll(async () => {
  app = await buildTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  clock.set('2026-12-13T12:00:00Z');
  ip = `10.2.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`; // el rate limit vive en memoria
});

const login = (payload: object) =>
  inject(app, { method: 'POST', url: '/v1/auth/login', payload, remoteAddress: ip });
const sidOf = (res: { cookies: Array<{ name: string; value: string }> }) =>
  res.cookies.find((c) => c.name === 'sid')?.value;

describe('POST /v1/auth/login', () => {
  it('200 + cookie sid httpOnly con credenciales correctas (email sin distinguir mayúsculas)', async () => {
    const u = await createUser(app, { email: 'ana@test.com' });
    const res = await login({ email: 'ANA@test.com', password: TEST_PASSWORD });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.id).toBe(u.id);
    expect(JSON.stringify(res.json())).not.toContain('passwordHash');
    const cookie = res.cookies.find((c) => c.name === 'sid');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.expires?.getTime()).toBe(clock.now().getTime() + 30 * 86400_000);
    expect(await app.db.select().from(sessions).where(eq(sessions.userId, u.id))).toHaveLength(1);
  });

  it('contraseña incorrecta y email inexistente dan 401 invalid_credentials con el mismo mensaje', async () => {
    await createUser(app, { email: 'ana@test.com' });
    const a = await login({ email: 'ana@test.com', password: 'otra-clave-incorrecta' });
    const b = await login({ email: 'nadie@test.com', password: 'otra-clave-incorrecta' });
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json()).toEqual(b.json());
    expect(a.json().error.code).toBe('invalid_credentials');
    expect(sidOf(a)).toBeUndefined();
  });

  it('400 si falta la contraseña', async () => {
    expect((await login({ email: 'ana@test.com' })).statusCode).toBe(400);
  });

  it('rate limit: 10 intentos por minuto por IP, el 11º da 429', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await login({ email: 'x@test.com', password: 'mal' })).statusCode).toBe(401);
    }
    const res = await login({ email: 'x@test.com', password: 'mal' });
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('rate_limited');
    clock.advance(60_001);
    expect((await login({ email: 'x@test.com', password: 'mal' })).statusCode).toBe(401);
  });
});

describe('POST /v1/auth/logout', () => {
  it('invalida la sesión en la DB y /me pasa a 401', async () => {
    await createUser(app, { email: 'ana@test.com' });
    const res = await login({ email: 'ana@test.com', password: TEST_PASSWORD });
    const cookie = `sid=${sidOf(res)}`;
    expect((await inject(app, { method: 'GET', url: '/v1/me', cookie })).statusCode).toBe(200);

    const out = await inject(app, { method: 'POST', url: '/v1/auth/logout', cookie });
    expect(out.statusCode).toBe(204);
    expect(await app.db.select().from(sessions)).toHaveLength(0);
    expect((await inject(app, { method: 'GET', url: '/v1/me', cookie })).statusCode).toBe(401);
  });

  it('solo cierra la sesión actual, no las otras del usuario', async () => {
    const u = await createUser(app, { email: 'ana@test.com' });
    const a = await login({ email: 'ana@test.com', password: TEST_PASSWORD });
    await login({ email: 'ana@test.com', password: TEST_PASSWORD });
    await inject(app, { method: 'POST', url: '/v1/auth/logout', cookie: `sid=${sidOf(a)}` });
    expect(await app.db.select().from(sessions).where(eq(sessions.userId, u.id))).toHaveLength(1);
  });

  it('sin sesión es idempotente (204)', async () => {
    expect((await inject(app, { method: 'POST', url: '/v1/auth/logout' })).statusCode).toBe(204);
  });
});
