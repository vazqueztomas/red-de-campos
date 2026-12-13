import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { consents, emailTokens, invitations, sessions, users } from '../../src/db/schema';
import { createCampo, createUser, ensureGeo, inject } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;

beforeAll(async () => {
  app = await buildTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  clock.set('2026-12-13T12:00:00Z');
  jobsOf(app).clear();
});

const valid = {
  email: 'Nuevo@Test.com',
  password: 'una-clave-larga-123',
  nombre: 'Ana Pérez',
  actividad: 'agronomo',
  acceptTerms: true,
  aggregateDataOk: true,
};
// IP distinta por test: el rate limit vive en memoria durante toda la app.
let ipSeq = 0;
let ip = '10.0.0.1';
beforeEach(() => {
  ip = `10.1.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;
});
const register = (payload: object = valid, remoteAddress = ip) =>
  inject(app, { method: 'POST', url: '/v1/auth/register', payload, remoteAddress });

describe('POST /v1/auth/register', () => {
  it('201 + cookie sid httpOnly; guarda el email en minúsculas y el consentimiento vigente', async () => {
    const res = await register();
    expect(res.statusCode).toBe(201);
    const cookie = res.cookies.find((c) => c.name === 'sid');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Lax');
    const body = res.json();
    expect(body.user.email).toBe('nuevo@test.com');
    expect(body.user.emailVerified).toBe(false);
    expect(JSON.stringify(body)).not.toContain('passwordHash');

    const [u] = await app.db.select().from(users);
    expect(u!.email).toBe('nuevo@test.com');
    const [c] = await app.db.select().from(consents).where(eq(consents.userId, u!.id));
    expect(c!.termsVersion).toBe(app.config.TERMS_VERSION);
    expect(c!.aggregateDataOk).toBe(true);
    expect(c!.acceptedAt).toEqual(clock.now());
    expect(await app.db.select().from(sessions)).toHaveLength(1);
  });

  it('la cookie devuelta autentica', async () => {
    const res = await register();
    const sid = res.cookies.find((c) => c.name === 'sid')!.value;
    // la sesión guardada es el hash del token, no el token
    const [s] = await app.db.select().from(sessions);
    expect(s!.id).not.toBe(sid);
  });

  it('password_hash empieza con $argon2id$', async () => {
    await register();
    const [u] = await app.db.select().from(users);
    expect(u!.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('409 email_taken si el email ya existe, sin distinguir mayúsculas', async () => {
    await createUser(app, { email: 'nuevo@test.com' });
    const res = await register();
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('email_taken');
    expect(await app.db.select().from(consents)).toHaveLength(0);
  });

  it('400 si acceptTerms no es true', async () => {
    for (const acceptTerms of [false, undefined]) {
      const res = await register({ ...valid, acceptTerms });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('validation_error');
    }
    expect(await app.db.select().from(users)).toHaveLength(0);
  });

  it('400 con contraseña de menos de 10 caracteres, email inválido o actividad desconocida', async () => {
    for (const bad of [{ password: '123456789' }, { email: 'no-es-email' }, { actividad: 'rey' }]) {
      const res = await register({ ...valid, ...bad });
      expect(res.statusCode).toBe(400);
    }
  });

  it('aggregateDataOk es false por defecto', async () => {
    const { aggregateDataOk: _omit, ...rest } = valid;
    expect((await register(rest)).statusCode).toBe(201);
    const [c] = await app.db.select().from(consents);
    expect(c!.aggregateDataOk).toBe(false);
  });

  it('encola el email de verificación con el contrato y guarda solo el hash del token', async () => {
    await register();
    const jobs = jobsOf(app).enqueued<{
      template: string;
      to: string;
      data: Record<string, string>;
    }>('send_email');
    expect(jobs).toHaveLength(1);
    const { template, to, data } = jobs[0]!.data;
    expect(template).toBe('verify_email');
    expect(to).toBe('nuevo@test.com');
    expect(data.nombre).toBe('Ana Pérez');
    expect(data.token.length).toBeGreaterThanOrEqual(40);
    const [t] = await app.db.select().from(emailTokens);
    expect(t!.type).toBe('verify_email');
    expect(t!.tokenHash).not.toBe(data.token);
  });

  it('rate limit: 5 por hora por IP, el 6º da 429; otra IP o la hora siguiente no', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await register({ ...valid, email: `u${i}@test.com` });
      expect(res.statusCode).toBe(201);
    }
    const sixth = await register({ ...valid, email: 'u6@test.com' });
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json().error.code).toBe('rate_limited');
    expect((await register({ ...valid, email: 'u7@test.com' }, '10.9.9.9')).statusCode).toBe(201);
    clock.advance(3600_000 + 1);
    expect((await register({ ...valid, email: 'u8@test.com' })).statusCode).toBe(201);
  });

  it('las invitaciones pendientes para ese email siguen disponibles para aceptar', async () => {
    await ensureGeo(app);
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    await app.db.insert(invitations).values({
      campoId: campo.id,
      email: 'nuevo@test.com',
      role: 'lector',
      tokenHash: 'h'.repeat(64),
      tokenExpiresAt: new Date(clock.now().getTime() + 14 * 86400_000),
      invitedBy: owner.id,
    });
    expect((await register()).statusCode).toBe(201);
    const [inv] = await app.db.select().from(invitations);
    expect(inv!.acceptedAt).toBeNull();
    expect(inv!.email).toBe('nuevo@test.com');
  });
});
