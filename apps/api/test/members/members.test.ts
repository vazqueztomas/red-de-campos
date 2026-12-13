import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campoMembers, invitations, notifications, usageEvents } from '../../src/db/schema';
import { claimPendingInvitations } from '../../src/modules/members/service';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, jobsOf, resetDb } from '../helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
  jobsOf(app).clear();
});

async function setup() {
  const owner = await createUser(app, { nombre: 'Rosa Responsable' });
  const campo = await createCampo(app, owner);
  return { owner, campo, cookie: await loginAs(app, owner) };
}
const call = (
  cookie: string | undefined,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
) => inject(app, { method, url, payload, ...(cookie ? { cookie } : {}) });
const memberRow = async (campoId: string, userId: string) =>
  (
    await app.db
      .select()
      .from(campoMembers)
      .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, userId)))
  )[0];
const tokenOf = () =>
  jobsOf(app).enqueued<{ data: { token: string } }>('send_email').at(-1)!.data.data.token;

describe('listar, cambiar y revocar', () => {
  it('solo el responsable lista miembros', async () => {
    const { owner, campo, cookie } = await setup();
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const ok = await call(cookie, 'GET', `/v1/campos/${campo.id}/members`);
    expect(ok.statusCode).toBe(200);
    expect(
      ok
        .json()
        .members.map((m: { userId: string }) => m.userId)
        .sort(),
    ).toEqual([owner.id, lector.id].sort());
    expect(ok.json().members[0]).not.toHaveProperty('passwordHash');
    const no = await call(await loginAs(app, lector), 'GET', `/v1/campos/${campo.id}/members`);
    expect(no.statusCode).toBe(403);
    expect((await call(undefined, 'GET', `/v1/campos/${campo.id}/members`)).statusCode).toBe(401);
  });

  it('cambia rol y vencimiento, y notifica', async () => {
    const { campo, cookie } = await setup();
    const u = await createUser(app);
    await addMember(app, campo, u, 'lector');
    const exp = new Date(app.clock.now().getTime() + 5 * 864e5).toISOString();
    const res = await call(cookie, 'PATCH', `/v1/campos/${campo.id}/members/${u.id}`, {
      role: 'editor',
      expiresAt: exp,
    });
    expect(res.statusCode).toBe(200);
    const row = await memberRow(campo.id, u.id);
    expect(row?.role).toBe('editor');
    expect(row?.expiresAt?.toISOString()).toBe(exp);
    const res2 = await call(cookie, 'PATCH', `/v1/campos/${campo.id}/members/${u.id}`, {
      expiresAt: null,
    });
    expect(res2.statusCode).toBe(200);
    expect((await memberRow(campo.id, u.id))?.expiresAt).toBeNull();
    expect(
      (await app.db.select().from(notifications).where(eq(notifications.userId, u.id))).length,
    ).toBe(2);
  });

  it('rechaza body vacío y vencimiento pasado', async () => {
    const { campo, cookie } = await setup();
    const u = await createUser(app);
    await addMember(app, campo, u, 'lector');
    expect(
      (await call(cookie, 'PATCH', `/v1/campos/${campo.id}/members/${u.id}`, {})).statusCode,
    ).toBe(400);
    const past = new Date(app.clock.now().getTime() - 864e5).toISOString();
    const r = await call(cookie, 'PATCH', `/v1/campos/${campo.id}/members/${u.id}`, {
      expiresAt: past,
    });
    expect(r.statusCode).toBe(400);
  });

  it('revoca un miembro; 404 si no es miembro', async () => {
    const { campo, cookie } = await setup();
    const u = await createUser(app);
    await addMember(app, campo, u, 'editor');
    expect(
      (await call(cookie, 'DELETE', `/v1/campos/${campo.id}/members/${u.id}`)).statusCode,
    ).toBe(204);
    expect(await memberRow(campo.id, u.id)).toBeUndefined();
    expect(
      (await call(cookie, 'DELETE', `/v1/campos/${campo.id}/members/${u.id}`)).statusCode,
    ).toBe(404);
  });

  it('no se puede quitar ni bajar al último responsable (409 last_responsable)', async () => {
    const { owner, campo, cookie } = await setup();
    const del = await call(cookie, 'DELETE', `/v1/campos/${campo.id}/members/${owner.id}`);
    expect(del.statusCode).toBe(409);
    expect(del.json().error.code).toBe('last_responsable');
    const down = await call(cookie, 'PATCH', `/v1/campos/${campo.id}/members/${owner.id}`, {
      role: 'editor',
    });
    expect(down.statusCode).toBe(409);
    expect(down.json().error.code).toBe('last_responsable');
    expect((await memberRow(campo.id, owner.id))?.role).toBe('responsable');
  });

  it('con otro responsable sí se puede bajar o quitar', async () => {
    const { owner, campo, cookie } = await setup();
    const second = await createUser(app);
    await addMember(app, campo, second, 'responsable');
    expect(
      (
        await call(cookie, 'PATCH', `/v1/campos/${campo.id}/members/${owner.id}`, {
          role: 'editor',
        })
      ).statusCode,
    ).toBe(200);
    // ahora el único responsable es `second`
    const c2 = await loginAs(app, second);
    expect(
      (await call(c2, 'DELETE', `/v1/campos/${campo.id}/members/${second.id}`)).statusCode,
    ).toBe(409);
  });

  it('un responsable vencido no cuenta como "otro responsable"', async () => {
    const { owner, campo, cookie } = await setup();
    const expired = await createUser(app);
    await addMember(app, campo, expired, 'responsable', new Date(app.clock.now().getTime() - 1000));
    const r = await call(cookie, 'DELETE', `/v1/campos/${campo.id}/members/${owner.id}`);
    expect(r.statusCode).toBe(409);
  });
});

describe('invitaciones', () => {
  it('email con cuenta: acceso directo + notificación + email access_decided', async () => {
    const { campo, cookie } = await setup();
    const u = await createUser(app, { email: 'Ana@Test.com' });
    const res = await call(cookie, 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: 'ana@test.com',
      role: 'editor',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('member_added');
    expect((await memberRow(campo.id, u.id))?.role).toBe('editor');
    const n = await app.db.select().from(notifications).where(eq(notifications.userId, u.id));
    expect(n.map((x) => x.type)).toEqual(['access_granted']);
    const mails = jobsOf(app).enqueued<{
      template: string;
      to: string;
      data: Record<string, unknown>;
    }>('send_email');
    expect(mails).toHaveLength(1);
    expect(mails[0]!.data).toEqual({
      template: 'access_decided',
      to: u.email,
      data: { campoName: campo.name, campoId: campo.id, decision: 'approve', role: 'editor' },
    });
    await new Promise((r) => setTimeout(r, 50)); // métrica no bloqueante
    const ev = await app.db.select().from(usageEvents).where(eq(usageEvents.userId, u.id));
    expect(ev.map((e) => [e.type, e.campoId])).toEqual([['acceso_aprobado', campo.id]]);
  });

  it('invitar a un miembro existente actualiza rol y vencimiento, sin duplicar', async () => {
    const { campo, cookie } = await setup();
    const u = await createUser(app);
    await addMember(app, campo, u, 'lector');
    const exp = new Date(app.clock.now().getTime() + 3 * 864e5).toISOString();
    const res = await call(cookie, 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: u.email,
      role: 'editor',
      expiresAt: exp,
    });
    expect(res.json().status).toBe('member_updated');
    const rows = await app.db
      .select()
      .from(campoMembers)
      .where(and(eq(campoMembers.campoId, campo.id), eq(campoMembers.userId, u.id)));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.role).toBe('editor');
    expect(rows[0]!.expiresAt?.toISOString()).toBe(exp);
  });

  it('invitar al último responsable con rol menor → 409', async () => {
    const { owner, campo, cookie } = await setup();
    const res = await call(cookie, 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: owner.email,
      role: 'lector',
    });
    expect(res.statusCode).toBe(409);
  });

  it('solo el responsable invita', async () => {
    const { campo } = await setup();
    const ed = await createUser(app);
    await addMember(app, campo, ed, 'editor');
    const res = await call(await loginAs(app, ed), 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: 'x@test.com',
      role: 'lector',
    });
    expect(res.statusCode).toBe(403);
  });

  it('email sin cuenta: crea invitación y encola el email; reinvitar renueva sin duplicar', async () => {
    const { campo, cookie } = await setup();
    const res = await call(cookie, 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: 'Nuevo@Test.com',
      role: 'lector',
    });
    expect(res.statusCode).toBe(201);
    const jobs = jobsOf(app).enqueued<{
      template: string;
      to: string;
      data: Record<string, unknown>;
    }>('send_email');
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.data).toMatchObject({
      template: 'invitation',
      to: 'nuevo@test.com',
      data: { campoName: campo.name, role: 'lector', invitadoPorNombre: 'Rosa Responsable' },
    });
    const first = tokenOf();
    await call(cookie, 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: 'nuevo@test.com',
      role: 'editor',
    });
    expect(await app.db.select().from(invitations)).toHaveLength(1);
    expect(tokenOf()).not.toBe(first);
    expect((await app.db.select().from(invitations))[0]!.role).toBe('editor');
    const pend = await call(cookie, 'GET', `/v1/campos/${campo.id}/invitations`);
    expect(pend.json().invitations).toHaveLength(1);
  });

  it('el token viejo queda inválido al renovar', async () => {
    const { campo, cookie } = await setup();
    await call(cookie, 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: 'n@test.com',
      role: 'lector',
    });
    const old = tokenOf();
    await call(cookie, 'POST', `/v1/campos/${campo.id}/invitations`, {
      email: 'n@test.com',
      role: 'lector',
    });
    const u = await createUser(app, { email: 'n@test.com' });
    const r = await call(await loginAs(app, u), 'POST', '/v1/invitations/accept', { token: old });
    expect(r.statusCode).toBe(400);
  });
});

describe('POST /invitations/accept', () => {
  async function invite(email = 'nuevo@test.com', role = 'editor', expiresAt?: string) {
    const s = await setup();
    await call(s.cookie, 'POST', `/v1/campos/${s.campo.id}/invitations`, {
      email,
      role,
      expiresAt,
    });
    return { ...s, token: tokenOf() };
  }

  it('requiere sesión', async () => {
    const { token } = await invite();
    expect((await call(undefined, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(
      401,
    );
  });

  it('registrado con ese email + token → crea el membership; reusar → 400', async () => {
    const exp = new Date(app.clock.now().getTime() + 10 * 864e5).toISOString();
    const { campo, owner, token } = await invite('nuevo@test.com', 'editor', exp);
    const u = await createUser(app, { email: 'nuevo@test.com' });
    const cookie = await loginAs(app, u);
    const res = await call(cookie, 'POST', '/v1/invitations/accept', { token });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ campoId: campo.id, role: 'editor' });
    const row = await memberRow(campo.id, u.id);
    expect(row?.role).toBe('editor');
    expect(row?.expiresAt?.toISOString()).toBe(exp);
    expect(row?.grantedBy).toBe(owner.id);
    expect((await call(cookie, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(400);
  });

  it('email distinto → 403 invitation_email_mismatch y no consume el token', async () => {
    const { campo, token } = await invite();
    const other = await createUser(app, { email: 'otro@test.com' });
    const res = await call(await loginAs(app, other), 'POST', '/v1/invitations/accept', { token });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('invitation_email_mismatch');
    expect(await memberRow(campo.id, other.id)).toBeUndefined();
    const right = await createUser(app, { email: 'nuevo@test.com' });
    expect(
      (await call(await loginAs(app, right), 'POST', '/v1/invitations/accept', { token }))
        .statusCode,
    ).toBe(200);
  });

  it('email sin verificar → 403 email_not_verified', async () => {
    const { token } = await invite();
    const u = await createUser(app, { email: 'nuevo@test.com', verified: false });
    const res = await call(await loginAs(app, u), 'POST', '/v1/invitations/accept', { token });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('email_not_verified');
  });

  it('token inexistente o vencido → 400', async () => {
    const { token } = await invite();
    const u = await createUser(app, { email: 'nuevo@test.com' });
    const cookie = await loginAs(app, u);
    expect(
      (await call(cookie, 'POST', '/v1/invitations/accept', { token: 'nope' })).statusCode,
    ).toBe(400);
    await app.db
      .update(invitations)
      .set({ tokenExpiresAt: new Date(app.clock.now().getTime() - 1000) });
    expect((await call(cookie, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(400);
  });

  it('el token vence a los 14 días', async () => {
    await invite();
    const [inv] = await app.db.select().from(invitations);
    expect(
      Math.abs(inv!.tokenExpiresAt.getTime() - app.clock.now().getTime() - 14 * 864e5),
    ).toBeLessThan(10_000);
  });

  it('si ya era miembro, actualiza en vez de duplicar', async () => {
    const { campo, token } = await invite('nuevo@test.com', 'editor');
    const u = await createUser(app, { email: 'nuevo@test.com' });
    await addMember(app, campo, u, 'lector');
    expect(
      (await call(await loginAs(app, u), 'POST', '/v1/invitations/accept', { token })).statusCode,
    ).toBe(200);
    const rows = await app.db.select().from(campoMembers).where(eq(campoMembers.userId, u.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.role).toBe('editor');
  });
});

describe('claimPendingInvitations', () => {
  it('acepta todas las pendientes vigentes de usuarios verificados', async () => {
    const a = await setup();
    const b = await setup();
    await call(a.cookie, 'POST', `/v1/campos/${a.campo.id}/invitations`, {
      email: 'nuevo@test.com',
      role: 'lector',
    });
    await call(b.cookie, 'POST', `/v1/campos/${b.campo.id}/invitations`, {
      email: 'nuevo@test.com',
      role: 'editor',
    });
    const u = await createUser(app, { email: 'nuevo@test.com' });
    const granted = await claimPendingInvitations(app.db, u, app.clock.now());
    expect(granted.map((g) => g.role).sort()).toEqual(['editor', 'lector']);
    expect((await memberRow(a.campo.id, u.id))?.role).toBe('lector');
    expect(await claimPendingInvitations(app.db, u, app.clock.now())).toEqual([]);
  });

  it('no hace nada con email sin verificar', async () => {
    const a = await setup();
    await call(a.cookie, 'POST', `/v1/campos/${a.campo.id}/invitations`, {
      email: 'nuevo@test.com',
      role: 'lector',
    });
    const u = await createUser(app, { email: 'nuevo@test.com', verified: false });
    expect(await claimPendingInvitations(app.db, u, app.clock.now())).toEqual([]);
    expect(await memberRow(a.campo.id, u.id)).toBeUndefined();
  });
});
