import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sessions } from '../../src/db/schema';
import { createSession } from '../../src/modules/auth/session';
import { createUser, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;

beforeAll(async () => {
  app = await buildTestApp({
    clock,
    setup(a) {
      a.get('/t/whoami', async (req) => ({
        id: req.user?.id ?? null,
        hasHash: req.user ? 'passwordHash' in req.user : false,
      }));
    },
  });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  clock.set('2026-12-13T12:00:00Z');
});

describe('createSession', () => {
  it('guarda sha256(token), no el token, y vence a los 30 días', async () => {
    const u = await createUser(app);
    const { token, expiresAt } = await createSession(app.db, u.id, {
      now: clock.now(),
      userAgent: 'vitest',
    });
    const [row] = await app.db.select().from(sessions).where(eq(sessions.userId, u.id));
    expect(row!.id).toBe(createHash('sha256').update(token).digest('hex'));
    expect(row!.id).not.toBe(token);
    expect(row!.userAgent).toBe('vitest');
    expect(expiresAt.toISOString()).toBe('2027-01-12T12:00:00.000Z');
    expect(row!.expiresAt.toISOString()).toBe(expiresAt.toISOString());
  });

  it('cada sesión tiene un token distinto', async () => {
    const u = await createUser(app);
    const a = await createSession(app.db, u.id, { now: clock.now() });
    const b = await createSession(app.db, u.id, { now: clock.now() });
    expect(a.token).not.toBe(b.token);
  });
});

describe('hook resolveSession', () => {
  it('sin cookie → req.user es null', async () => {
    const res = await inject(app, { method: 'GET', url: '/t/whoami' });
    expect(res.json().id).toBeNull();
  });

  it('con cookie válida → req.user (sin passwordHash)', async () => {
    const u = await createUser(app);
    const res = await inject(app, {
      method: 'GET',
      url: '/t/whoami',
      cookie: await loginAs(app, u),
    });
    expect(res.json()).toEqual({ id: u.id, hasHash: false });
  });

  it('cookie con un token desconocido → null', async () => {
    const res = await inject(app, { method: 'GET', url: '/t/whoami', cookie: 'sid=inventado' });
    expect(res.json().id).toBeNull();
  });

  it('sesión vencida → null', async () => {
    const u = await createUser(app);
    const cookie = await loginAs(app, u);
    clock.advance(31 * 24 * 3600 * 1000);
    const res = await inject(app, { method: 'GET', url: '/t/whoami', cookie });
    expect(res.json().id).toBeNull();
  });

  it('sesión borrada de la DB → null', async () => {
    const u = await createUser(app);
    const cookie = await loginAs(app, u);
    await app.db.delete(sessions);
    const res = await inject(app, { method: 'GET', url: '/t/whoami', cookie });
    expect(res.json().id).toBeNull();
  });
});
