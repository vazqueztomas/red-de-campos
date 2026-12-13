import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campoMembers, inviteLinks, inviteLinkUses, notifications } from '../../src/db/schema';
import { hashInviteToken } from '../../src/modules/invite-links/service';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  clock.set('2026-12-13T12:00:00Z');
  await resetDb(app.db);
  await ensureGeo(app);
});

const DAY = 24 * 3600 * 1000;
const call = (
  cookie: string | undefined,
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  payload?: object,
) => inject(app, { method, url, payload, ...(cookie ? { cookie } : {}) });

async function setup() {
  const owner = await createUser(app, { nombre: 'Rosa Responsable' });
  const campo = await createCampo(app, owner, { name: 'El Ombú' });
  return { owner, campo, cookie: await loginAs(app, owner) };
}

async function createLink(cookie: string, campoId: string, body: object = { role: 'lector' }) {
  const res = await call(cookie, 'POST', `/v1/campos/${campoId}/invite-links`, body);
  expect(res.statusCode).toBe(201);
  const json = res.json() as { id: string; url: string; expiresAt: string };
  return { ...json, token: json.url.split('/i/')[1]! };
}

const memberRow = async (campoId: string, userId: string) =>
  (
    await app.db
      .select()
      .from(campoMembers)
      .where(and(eq(campoMembers.campoId, campoId), eq(campoMembers.userId, userId)))
  )[0];

describe('crear y listar links', () => {
  it('solo un responsable crea links; el token no se guarda en claro', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id);
    expect(link.url).toMatch(/^http.+\/i\/[A-Za-z0-9_-]{24}$/);
    // 7 días por defecto
    expect(new Date(link.expiresAt).getTime() - clock.now().getTime()).toBe(7 * DAY);
    const [row] = await app.db.select().from(inviteLinks);
    expect(row!.tokenHash).toBe(hashInviteToken(link.token));
    expect(JSON.stringify(row)).not.toContain(link.token);
    expect(row!.maxUses).toBe(1);

    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const no = await call(
      await loginAs(app, lector),
      'POST',
      `/v1/campos/${campo.id}/invite-links`,
      {
        role: 'lector',
      },
    );
    expect(no.statusCode).toBe(403);
    expect((await call(undefined, 'GET', `/v1/campos/${campo.id}/invite-links`)).statusCode).toBe(
      401,
    );
  });

  it('un link de encargado no puede ser para varias personas', async () => {
    const { campo, cookie } = await setup();
    const res = await call(cookie, 'POST', `/v1/campos/${campo.id}/invite-links`, {
      role: 'responsable',
      maxUses: 5,
    });
    expect(res.statusCode).toBe(400);
    const bad = await call(cookie, 'POST', `/v1/campos/${campo.id}/invite-links`, {
      role: 'lector',
      validDays: 400,
    });
    expect(bad.statusCode).toBe(400);
  });

  it('lista los links con su estado y quién entró', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id, { role: 'editor', label: 'Juan' });
    const juan = await createUser(app, { nombre: 'Juan Muestreador' });
    await call(await loginAs(app, juan), 'POST', '/v1/invite-links/accept', { token: link.token });
    const res = await call(cookie, 'GET', `/v1/campos/${campo.id}/invite-links`);
    expect(res.statusCode).toBe(200);
    const [item] = res.json().links;
    expect(item).toMatchObject({ label: 'Juan', role: 'editor', state: 'used', usesCount: 1 });
    expect(item.uses).toEqual([
      expect.objectContaining({ userId: juan.id, nombre: 'Juan Muestreador', role: 'editor' }),
    ]);
    expect(item).not.toHaveProperty('tokenHash');
  });
});

describe('vista previa (sin sesión)', () => {
  it('muestra quién invita a qué campo, sin ubicación', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id, { role: 'editor', accessDays: 90 });
    const res = await call(undefined, 'POST', '/v1/invite-links/preview', { token: link.token });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      status: 'valid',
      invitadoPorNombre: 'Rosa Responsable',
      role: 'editor',
      accessDays: 90,
      campo: { name: 'El Ombú', localidad: 'Pergamino' },
    });
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/location|lat|lng|coordinates|campoId/);
  });

  it('token inexistente → not_found; vencido → expired', async () => {
    const { campo, cookie } = await setup();
    const none = await call(undefined, 'POST', '/v1/invite-links/preview', {
      token: 'x'.repeat(24),
    });
    expect(none.json()).toEqual({ status: 'not_found' });
    const link = await createLink(cookie, campo.id, { role: 'lector', validDays: 1 });
    clock.advance(DAY + 1);
    const res = await call(undefined, 'POST', '/v1/invite-links/preview', { token: link.token });
    expect(res.json().status).toBe('expired');
  });

  it('limita los intentos por IP', async () => {
    let last = 0;
    for (let i = 0; i < 61; i++) {
      last = (
        await call(undefined, 'POST', '/v1/invite-links/preview', {
          token: `tok${i}`.padEnd(24, 'z'),
        })
      ).statusCode;
    }
    expect(last).toBe(429);
  });
});

describe('entrar con el link', () => {
  it('da el rol y el vencimiento, deja auditoría y avisa a quien invitó', async () => {
    const { owner, campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id, { role: 'editor', accessDays: 30 });
    const juan = await createUser(app, { nombre: 'Juan', verified: false });
    const res = await call(await loginAs(app, juan), 'POST', '/v1/invite-links/accept', {
      token: link.token,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      campoId: campo.id,
      campoName: 'El Ombú',
      role: 'editor',
      joined: true,
    });
    const m = await memberRow(campo.id, juan.id);
    expect(m!.role).toBe('editor');
    expect(m!.expiresAt!.getTime()).toBe(clock.now().getTime() + 30 * DAY);
    expect(m!.grantedBy).toBe(owner.id);
    const uses = await app.db.select().from(inviteLinkUses);
    expect(uses).toEqual([expect.objectContaining({ userId: juan.id, role: 'editor' })]);
    const notes = await app.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, owner.id));
    expect(notes.map((n) => n.type)).toContain('invitation_accepted');
  });

  it('un link para una persona no sirve para una segunda', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id);
    const a = await createUser(app);
    const b = await createUser(app);
    const cookieA = await loginAs(app, a);
    expect(
      (await call(cookieA, 'POST', '/v1/invite-links/accept', { token: link.token })).statusCode,
    ).toBe(200);
    // Volver a abrirlo es idempotente para quien ya entró.
    const again = await call(cookieA, 'POST', '/v1/invite-links/accept', { token: link.token });
    expect(again.json()).toMatchObject({ joined: false, campoId: campo.id });
    const prev = await call(cookieA, 'POST', '/v1/invite-links/preview', { token: link.token });
    expect(prev.json()).toMatchObject({ status: 'valid', alreadyMember: true, campoId: campo.id });

    const resB = await call(await loginAs(app, b), 'POST', '/v1/invite-links/accept', {
      token: link.token,
    });
    expect(resB.statusCode).toBe(410);
    expect(resB.json().error.code).toBe('invite_link_used');
    expect(await memberRow(campo.id, b.id)).toBeUndefined();
  });

  it('un link para varias personas sirve hasta el tope', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id, { role: 'lector', maxUses: 2 });
    for (const expected of [200, 200, 410]) {
      const u = await createUser(app);
      const res = await call(await loginAs(app, u), 'POST', '/v1/invite-links/accept', {
        token: link.token,
      });
      expect(res.statusCode).toBe(expected);
    }
  });

  it('vencido o anulado: mensaje claro y sin acceso', async () => {
    const { campo, cookie } = await setup();
    const vencido = await createLink(cookie, campo.id, { role: 'lector', validDays: 1 });
    const anulado = await createLink(cookie, campo.id);
    const del = await call(cookie, 'DELETE', `/v1/campos/${campo.id}/invite-links/${anulado.id}`);
    expect(del.statusCode).toBe(204);
    clock.advance(DAY + 1);
    const u = await createUser(app);
    const c = await loginAs(app, u);
    const r1 = await call(c, 'POST', '/v1/invite-links/accept', { token: vencido.token });
    expect(r1.json().error.code).toBe('invite_link_expired');
    const r2 = await call(c, 'POST', '/v1/invite-links/accept', { token: anulado.token });
    expect(r2.json().error.code).toBe('invite_link_revoked');
    const r3 = await call(c, 'POST', '/v1/invite-links/accept', { token: 'y'.repeat(24) });
    expect(r3.statusCode).toBe(404);
    expect(await memberRow(campo.id, u.id)).toBeUndefined();
  });

  it('no baja de rol a quien ya tiene más permisos ni gasta el link', async () => {
    const { owner, campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id, { role: 'lector' });
    const res = await call(cookie, 'POST', '/v1/invite-links/accept', { token: link.token });
    expect(res.json()).toMatchObject({ role: 'responsable', joined: false });
    expect((await memberRow(campo.id, owner.id))!.role).toBe('responsable');
    const [row] = await app.db.select().from(inviteLinks);
    expect(row!.usesCount).toBe(0);
  });

  it('a quien le sacaron el acceso no puede volver con el mismo link', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id, { role: 'lector', maxUses: 5 });
    const u = await createUser(app);
    const c = await loginAs(app, u);
    await call(c, 'POST', '/v1/invite-links/accept', { token: link.token });
    await call(cookie, 'DELETE', `/v1/campos/${campo.id}/members/${u.id}`);
    const res = await call(c, 'POST', '/v1/invite-links/accept', { token: link.token });
    expect(res.statusCode).toBe(410);
    expect(await memberRow(campo.id, u.id)).toBeUndefined();
  });

  it('exige sesión', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id);
    const res = await call(undefined, 'POST', '/v1/invite-links/accept', { token: link.token });
    expect(res.statusCode).toBe(401);
  });
});

describe('volver a enviar', () => {
  it('genera un link nuevo y el viejo deja de andar', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id, { role: 'lector', validDays: 1 });
    clock.advance(DAY / 2);
    const res = await call(cookie, 'POST', `/v1/campos/${campo.id}/invite-links/${link.id}/renew`);
    expect(res.statusCode).toBe(200);
    const renewed = res.json();
    expect(renewed.url).not.toBe(link.url);
    expect(new Date(renewed.expiresAt).getTime()).toBe(clock.now().getTime() + DAY);
    const old = await call(undefined, 'POST', '/v1/invite-links/preview', { token: link.token });
    expect(old.json().status).toBe('not_found');
    const token = renewed.url.split('/i/')[1];
    const fresh = await call(undefined, 'POST', '/v1/invite-links/preview', { token });
    expect(fresh.json().status).toBe('valid');
  });

  it('no se puede renovar un link anulado ni el de otro campo', async () => {
    const { owner, campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id);
    await call(cookie, 'DELETE', `/v1/campos/${campo.id}/invite-links/${link.id}`);
    const res = await call(cookie, 'POST', `/v1/campos/${campo.id}/invite-links/${link.id}/renew`);
    expect(res.statusCode).toBe(409);
    const otro = await createCampo(app, owner, { name: 'Otro' });
    const cross = await call(cookie, 'DELETE', `/v1/campos/${otro.id}/invite-links/${link.id}`);
    expect(cross.statusCode).toBe(404);
  });
});

describe('modo demo', () => {
  it('un link de un campo real no sirve a una cuenta demo', async () => {
    const { campo, cookie } = await setup();
    const link = await createLink(cookie, campo.id);
    const demo = await createUser(app, { email: 'muestreador@demo.tranquera.invalid' });
    const c = await loginAs(app, demo);
    const prev = await call(c, 'POST', '/v1/invite-links/preview', { token: link.token });
    expect(prev.json()).toEqual({ status: 'not_found' });
    const res = await call(c, 'POST', '/v1/invite-links/accept', { token: link.token });
    expect(res.statusCode).toBe(404);
  });
});
