import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { emailTokens, sessions, users } from '../../src/db/schema';
import { createUser, inject, loginAs, TEST_PASSWORD } from '../factories';
import { buildTestApp, createTestClock, jobsOf, readOutbox, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
let ip = '';
let ipSeq = 0;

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
  ip = `10.4.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`; // el rate limit vive en memoria
});

type EmailJob = { template: string; to: string; data: { nombre: string; token: string } };
const emails = (template?: string) =>
  jobsOf(app)
    .enqueued<EmailJob>('send_email')
    .map((j) => j.data)
    .filter((d) => !template || d.template === template);
const post = (url: string, payload: object, cookie?: string) =>
  inject(app, { method: 'POST', url: `/v1/auth/${url}`, payload, cookie, remoteAddress: ip });

async function registerNew(email = 'nueva@test.com') {
  const res = await post('register', {
    email,
    password: 'una-clave-larga-123',
    nombre: 'Nueva',
    actividad: 'otro',
    acceptTerms: true,
  });
  expect(res.statusCode).toBe(201);
  return `sid=${res.cookies.find((c) => c.name === 'sid')!.value}`;
}

describe('verificación de email', () => {
  it('verify-email con un token válido setea email_verified_at', async () => {
    await registerNew();
    const [mail] = emails('verify_email');
    const res = await post('verify-email', { token: mail!.data.token });
    expect(res.statusCode).toBe(200);
    const [u] = await app.db.select().from(users);
    expect(u!.emailVerifiedAt).toEqual(clock.now());
  });

  it('reusar el token → 400 invalid_token', async () => {
    await registerNew();
    const token = emails('verify_email')[0]!.data.token;
    expect((await post('verify-email', { token })).statusCode).toBe(200);
    const again = await post('verify-email', { token });
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe('invalid_token');
  });

  it('token inexistente, vencido o de otro tipo → 400', async () => {
    const cookie = await registerNew();
    expect((await post('verify-email', { token: 'x'.repeat(43) })).statusCode).toBe(400);
    const token = emails('verify_email')[0]!.data.token;
    clock.advance(7 * 86400_000 + 1000);
    expect((await post('verify-email', { token })).statusCode).toBe(400);
    expect((await app.db.select().from(users))[0]!.emailVerifiedAt).toBeNull();

    // un token de reset no sirve para verificar
    clock.set('2026-12-13T12:00:00Z');
    await post('forgot-password', { email: 'nueva@test.com' });
    const reset = emails('reset_password')[0]!.data.token;
    expect((await post('verify-email', { token: reset })).statusCode).toBe(400);
    expect(cookie).toBeTruthy();
  });

  it('el registro encola el email de verificación (no lo escribe directo)', async () => {
    // El worker real es de A10; acá solo se comprueba el contrato del job encolado.
    await registerNew();
    const [job] = jobsOf(app).enqueued<EmailJob>('send_email');
    expect(job!.data).toMatchObject({
      template: 'verify_email',
      to: 'nueva@test.com',
      data: { nombre: 'Nueva' },
    });
    expect(readOutbox(app)).toEqual([]); // nada se escribe directo desde la ruta
  });

  it('resend-verification: requiere sesión, invalida el token anterior y encola uno nuevo', async () => {
    const cookie = await registerNew();
    const old = emails('verify_email')[0]!.data.token;
    expect((await post('resend-verification', {})).statusCode).toBe(401);
    expect((await post('resend-verification', {}, cookie)).statusCode).toBe(200);
    const mails = emails('verify_email');
    expect(mails).toHaveLength(2);
    expect((await post('verify-email', { token: old })).statusCode).toBe(400);
    expect((await post('verify-email', { token: mails[1]!.data.token })).statusCode).toBe(200);
    // ya verificado: no encola otro
    await post('resend-verification', {}, cookie);
    expect(emails('verify_email')).toHaveLength(2);
  });
});

describe('forgot-password / reset-password', () => {
  it('forgot-password responde 200 aunque el email no exista y no encola nada', async () => {
    const res = await post('forgot-password', { email: 'nadie@test.com' });
    expect(res.statusCode).toBe(200);
    expect(emails()).toHaveLength(0);
    expect(await app.db.select().from(emailTokens)).toHaveLength(0);
  });

  it('con cuenta existente responde igual y encola reset_password con el contrato', async () => {
    const u = await createUser(app, { email: 'ana@test.com', nombre: 'Ana' });
    const a = await post('forgot-password', { email: 'ANA@test.com' });
    const b = await post('forgot-password', { email: 'nadie@test.com' });
    expect(a.json()).toEqual(b.json());
    const mails = emails('reset_password');
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'ana@test.com', data: { nombre: 'Ana' } });
    const [t] = await app.db.select().from(emailTokens).where(eq(emailTokens.userId, u.id));
    expect(t!.tokenHash).not.toBe(mails[0]!.data.token);
    expect(t!.expiresAt).toEqual(new Date(clock.now().getTime() + 3600_000));
  });

  it('reset-password cambia la contraseña e invalida todas las sesiones', async () => {
    const u = await createUser(app, { email: 'ana@test.com' });
    const cookie1 = await loginAs(app, u);
    await loginAs(app, u);
    await post('forgot-password', { email: 'ana@test.com' });
    const token = emails('reset_password')[0]!.data.token;

    const res = await post('reset-password', { token, password: 'clave-nueva-muy-larga' });
    expect(res.statusCode).toBe(200);
    expect(await app.db.select().from(sessions).where(eq(sessions.userId, u.id))).toHaveLength(0);
    expect((await inject(app, { method: 'GET', url: '/v1/me', cookie: cookie1 })).statusCode).toBe(
      401,
    );

    const old = await post('login', { email: 'ana@test.com', password: TEST_PASSWORD });
    expect(old.statusCode).toBe(401);
    const fresh = await post('login', { email: 'ana@test.com', password: 'clave-nueva-muy-larga' });
    expect(fresh.statusCode).toBe(200);
  });

  it('el token de reset es de un solo uso, vence a la hora y valida la contraseña', async () => {
    await createUser(app, { email: 'ana@test.com' });
    await post('forgot-password', { email: 'ana@test.com' });
    const token = emails('reset_password')[0]!.data.token;

    expect((await post('reset-password', { token, password: 'corta' })).statusCode).toBe(400);
    expect(
      (await post('reset-password', { token, password: 'clave-nueva-muy-larga' })).statusCode,
    ).toBe(200);
    const again = await post('reset-password', { token, password: 'otra-clave-muy-larga' });
    expect(again.statusCode).toBe(400);
    expect(again.json().error.code).toBe('invalid_token');

    await post('forgot-password', { email: 'ana@test.com' });
    const t2 = emails('reset_password')[1]!.data.token;
    clock.advance(3600_000 + 1000);
    expect(
      (await post('reset-password', { token: t2, password: 'otra-clave-muy-larga' })).statusCode,
    ).toBe(400);
  });

  it('un reset nuevo invalida los tokens de reset pendientes al usar uno', async () => {
    await createUser(app, { email: 'ana@test.com' });
    await post('forgot-password', { email: 'ana@test.com' });
    await post('forgot-password', { email: 'ana@test.com' });
    const [t1, t2] = emails('reset_password');
    expect(
      (await post('reset-password', { token: t1!.data.token, password: 'clave-nueva-muy-larga' }))
        .statusCode,
    ).toBe(200);
    expect(
      (await post('reset-password', { token: t2!.data.token, password: 'otra-clave-muy-larga' }))
        .statusCode,
    ).toBe(400);
  });

  it('forgot-password tiene rate limit (5 por hora por IP)', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await post('forgot-password', { email: 'nadie@test.com' })).statusCode).toBe(200);
    }
    expect((await post('forgot-password', { email: 'nadie@test.com' })).statusCode).toBe(429);
  });
});
