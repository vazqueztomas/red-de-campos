import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { createOffMailer } from '../src/modules/mailer';
import { createUser, ensureGeo, GEO, inject, loginAs, TEST_PASSWORD } from './factories';
import { buildTestApp, jobsOf, resetDb } from './helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;

beforeAll(async () => {
  app = await buildTestApp({ config: { MAIL_DRIVER: 'off' } });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
  jobsOf(app).clear();
});

const campoBody = {
  name: 'La Esperanza',
  countryCode: 'AR',
  area1Id: GEO.buenosAires,
  area2Id: GEO.pergamino,
  localidad: 'Pergamino',
  location: { lat: -33.89, lng: -60.57 },
  superficieHa: 250,
  showResponsableName: true,
  hidden: false,
  modoLotes: false,
};

describe('MAIL_DRIVER=off (MVP sin email)', () => {
  it('config: producción acepta off sin RESEND_API_KEY', () => {
    const c = loadConfig({
      DATABASE_URL: 'postgres://u:p@h/d',
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'blob',
      BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_x_y',
      MAIL_DRIVER: 'off',
    });
    expect(c.MAIL_DRIVER).toBe('off');
  });

  it('el driver off no manda nada y no loguea destinatario ni datos', async () => {
    const log = vi.fn();
    await createOffMailer(log).send('verify_email', 'ana@example.com', { token: 'secreto' });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain('verify_email');
    expect(log.mock.calls[0]![0]).not.toMatch(/ana@|secreto/);
  });

  it('GET /v1/config dice que no hay email', async () => {
    const res = await inject(app, { method: 'GET', url: '/v1/config' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ emailEnabled: false });
  });

  it('el registro no encola email de verificación y la cuenta ya puede crear un campo', async () => {
    const reg = await inject(app, {
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: 'nuevo@example.com',
        password: TEST_PASSWORD,
        nombre: 'Nuevo',
        actividad: 'productor',
        acceptTerms: true,
        aggregateDataOk: false,
      },
    });
    expect(reg.statusCode).toBe(201);
    expect(jobsOf(app).enqueued('send_email')).toHaveLength(0);
    const cookie = reg.headers['set-cookie']!.toString().split(';')[0]!;
    const res = await inject(app, {
      method: 'POST',
      url: '/v1/campos',
      payload: campoBody,
      cookie,
    });
    expect(res.statusCode).toBe(201);
  });

  it('recuperar contraseña y reenviar verificación → 503 email_disabled', async () => {
    const forgot = await inject(app, {
      method: 'POST',
      url: '/v1/auth/forgot-password',
      payload: { email: 'x@example.com' },
    });
    expect(forgot.statusCode).toBe(503);
    expect(forgot.json().error.code).toBe('email_disabled');
    const user = await createUser(app, { verified: false });
    const resend = await inject(app, {
      method: 'POST',
      url: '/v1/auth/resend-verification',
      cookie: await loginAs(app, user),
    });
    expect(resend.statusCode).toBe(503);
  });

  it('invitar a alguien sin cuenta devuelve el link; con ese link acepta sin email verificado', async () => {
    const owner = await createUser(app);
    const ownerCookie = await loginAs(app, owner);
    const campo = await inject(app, {
      method: 'POST',
      url: '/v1/campos',
      payload: campoBody,
      cookie: ownerCookie,
    });
    const campoId = campo.json().campo?.id ?? campo.json().id;
    const inv = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${campoId}/invitations`,
      payload: { email: 'invitada@example.com', role: 'lector' },
      cookie: ownerCookie,
    });
    expect(inv.statusCode).toBe(201);
    const { inviteUrl, token } = inv.json();
    expect(token).toBeUndefined();
    expect(inviteUrl).toMatch(/^http:\/\/localhost:3000\/invitaciones\/aceptar\?token=/);

    const invitada = await createUser(app, { email: 'invitada@example.com', verified: false });
    const accept = await inject(app, {
      method: 'POST',
      url: '/v1/invitations/accept',
      payload: { token: new URL(inviteUrl).searchParams.get('token') },
      cookie: await loginAs(app, invitada),
    });
    expect(accept.statusCode).toBe(200);
    expect(accept.json()).toMatchObject({ campoId, role: 'lector' });
  });
});

describe('con email (MAIL_DRIVER=console)', () => {
  let mailApp: Awaited<ReturnType<typeof buildTestApp>>;
  beforeAll(async () => {
    mailApp = await buildTestApp();
  });
  afterAll(async () => {
    await mailApp.close();
  });

  it('GET /v1/config dice que hay email', async () => {
    expect((await inject(mailApp, { method: 'GET', url: '/v1/config' })).json()).toEqual({
      emailEnabled: true,
    });
  });
});
