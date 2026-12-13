import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campoMembers, usageEvents } from '../src/db/schema';
import { createCampo, createUser, ensureGeo, inject, loginAs, TEST_PASSWORD } from './factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from './helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
let ipSeq = 0;
beforeAll(async () => {
  app = await buildTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
  clock.set('2026-12-13T12:00:00Z');
  jobsOf(app).clear();
});

type Mail = { template: string; to: string; data: Record<string, unknown> };
const mails = (template: string) =>
  jobsOf(app)
    .enqueued<Mail>('send_email')
    .map((j) => j.data)
    .filter((m) => m.template === template);
const flush = () => new Promise((r) => setTimeout(r, 50));
const ip = () => `10.9.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;

describe('invitación pendiente + registro + verify-email', () => {
  it('crea el membership recién al verificar el email', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const inv = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${campo.id}/invitations`,
      payload: { email: 'nuevo@test.com', role: 'editor' },
      cookie: await loginAs(app, owner),
    });
    expect(inv.json().status).toBe('invited');

    const reg = await inject(app, {
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: 'Nuevo@test.com',
        password: TEST_PASSWORD,
        nombre: 'Nuevo',
        actividad: 'otro',
        acceptTerms: true,
      },
      remoteAddress: ip(),
    });
    expect(reg.statusCode).toBe(201);
    const memberOf = async () =>
      app.db
        .select()
        .from(campoMembers)
        .where(eq(campoMembers.campoId, campo.id))
        .then((rows) => rows.filter((r) => r.role === 'editor'));
    // Sin verificar todavía: no hay acceso.
    expect(await memberOf()).toHaveLength(0);

    const [verify] = mails('verify_email');
    const res = await inject(app, {
      method: 'POST',
      url: '/v1/auth/verify-email',
      payload: { token: (verify!.data as { token: string }).token },
      remoteAddress: ip(),
    });
    expect(res.statusCode).toBeLessThan(300);
    const rows = await memberOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: 'editor' });
  });
});

describe('emails access_decided llevan campoId', () => {
  it('solicitud aprobada por el responsable', async () => {
    const owner = await createUser(app);
    const other = await createUser(app);
    const campo = await createCampo(app, owner);
    const r = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${campo.id}/access-requests`,
      payload: {},
      cookie: await loginAs(app, other),
    });
    const res = await inject(app, {
      method: 'POST',
      url: `/v1/access-requests/${r.json().id}/decision`,
      payload: { decision: 'approve', role: 'lector' },
      cookie: await loginAs(app, owner),
    });
    expect(res.statusCode).toBe(200);
    expect(mails('access_decided')[0]!.data).toMatchObject({ campoId: campo.id });
  });
});

describe('acceso directo y evento acceso_aprobado', () => {
  it('lo registra a nombre del receptor y el resumen de uso lo cuenta', async () => {
    const admin = await createUser(app, { isAdmin: true });
    const owner = await createUser(app);
    const other = await createUser(app);
    const campo = await createCampo(app, owner);
    const exp = new Date(clock.now().getTime() + 5 * 864e5).toISOString();
    const res = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${campo.id}/invitations`,
      payload: { email: other.email, role: 'lector', expiresAt: exp },
      cookie: await loginAs(app, owner),
    });
    expect(res.json().status).toBe('member_added');
    expect(mails('access_decided')[0]).toMatchObject({
      to: other.email,
      data: {
        campoName: campo.name,
        campoId: campo.id,
        decision: 'approve',
        role: 'lector',
        expiresAt: exp,
      },
    });
    await flush();
    const ev = await app.db
      .select()
      .from(usageEvents)
      .where(and(eq(usageEvents.type, 'acceso_aprobado')));
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ userId: other.id, campoId: campo.id });

    const sum = await inject(app, {
      method: 'GET',
      url: '/v1/admin/usage/summary?desde=2020-01-01&hasta=2099-01-01',
      cookie: await loginAs(app, admin),
    });
    expect(sum.json()).toMatchObject({ accesosAprobados: 1, usuariosActivos: 1 });
  });
});
