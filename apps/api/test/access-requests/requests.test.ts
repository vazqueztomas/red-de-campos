import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  accessRequests,
  campoMembers,
  campos,
  notifications,
  usageEvents,
} from '../../src/db/schema';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb, type TestClock } from '../helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;
let clock: TestClock;
const DAY = 24 * 3600 * 1000;

beforeAll(async () => {
  clock = createTestClock('2026-12-13T12:00:00Z');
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

async function setup() {
  const owner = await createUser(app, { nombre: 'Dueño' });
  const other = await createUser(app, { nombre: 'Ana', actividad: 'agronomo' });
  const campo = await createCampo(app, owner);
  return { owner, other, campo };
}

async function request(user: { id: string }, campoId: string, message?: string) {
  return inject(app, {
    method: 'POST',
    url: `/v1/campos/${campoId}/access-requests`,
    payload: message ? { message } : {},
    cookie: await loginAs(app, user),
  });
}

async function decide(user: { id: string }, id: string, payload: object) {
  return inject(app, {
    method: 'POST',
    url: `/v1/access-requests/${id}/decision`,
    payload,
    cookie: await loginAs(app, user),
  });
}

const flush = () => new Promise((r) => setTimeout(r, 50));

describe('crear solicitud', () => {
  it('201, notifica al responsable, encola email y registra métrica', async () => {
    const { owner, other, campo } = await setup();
    const res = await request(other, campo.id, 'Quiero ver los datos');
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('pending');
    expect(res.json().decisionTokenHash).toBeUndefined();

    const notifs = await app.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, owner.id));
    expect(notifs).toHaveLength(1);
    expect(notifs[0]!.type).toBe('access_requested');

    const emails = jobsOf(app).enqueued<{
      template: string;
      to: string;
      data: Record<string, unknown>;
    }>('send_email');
    expect(emails).toHaveLength(1);
    expect(emails[0]!.data.template).toBe('access_requested');
    expect(emails[0]!.data.to).toBe(owner.email);
    expect(emails[0]!.data.data).toMatchObject({
      campoName: campo.name,
      solicitanteNombre: 'Ana',
      solicitanteActividad: 'agronomo',
      mensaje: 'Quiero ver los datos',
    });
    expect(typeof (emails[0]!.data.data as { token: string }).token).toBe('string');

    await flush();
    const ev = await app.db.select().from(usageEvents);
    expect(ev.map((e) => e.type)).toContain('acceso_solicitado');
  });

  it('guarda solo el hash del token, con vencimiento a 7 días', async () => {
    const { other, campo } = await setup();
    await request(other, campo.id);
    const token = (
      jobsOf(app).enqueued<{ data: { data: { token: string } } }>('send_email')[0]!
        .data as never as { data: { token: string } }
    ).data.token;
    const [row] = await app.db.select().from(accessRequests);
    expect(row!.decisionTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.decisionTokenHash).not.toBe(token);
    expect(row!.decisionTokenExpiresAt!.getTime()).toBe(clock.now().getTime() + 7 * DAY);
  });

  it('avisa a todos los responsables', async () => {
    const { owner, other, campo } = await setup();
    const second = await createUser(app);
    await addMember(app, campo, second, 'responsable');
    await request(other, campo.id);
    expect(jobsOf(app).enqueued('send_email')).toHaveLength(2);
    const n = await app.db.select().from(notifications);
    expect(n.map((x) => x.userId).sort()).toEqual([owner.id, second.id].sort());
  });

  it('409 si ya hay una pendiente', async () => {
    const { other, campo } = await setup();
    expect((await request(other, campo.id)).statusCode).toBe(201);
    expect((await request(other, campo.id)).statusCode).toBe(409);
  });

  it('409 si ya tiene acceso vigente (sin vencimiento o venciendo en más de 7 días)', async () => {
    const { other, campo } = await setup();
    await addMember(app, campo, other, 'lector', new Date(clock.now().getTime() + 8 * DAY));
    expect((await request(other, campo.id)).statusCode).toBe(409);
    await addMember(app, campo, other, 'lector', null);
    expect((await request(other, campo.id)).statusCode).toBe(409);
  });

  it('extensión: con acceso que vence en <=7 días se puede pedir y al aprobar se actualiza el vencimiento', async () => {
    const { owner, other, campo } = await setup();
    await addMember(app, campo, other, 'lector', new Date(clock.now().getTime() + 5 * DAY));
    const res = await request(other, campo.id);
    expect(res.statusCode).toBe(201);
    const ok = await decide(owner, res.json().id, {
      decision: 'approve',
      role: 'lector',
      expiresInDays: 30,
    });
    expect(ok.statusCode).toBe(200);
    const [m] = await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id));
    expect(m!.expiresAt!.getTime()).toBe(clock.now().getTime() + 30 * DAY);
    const members = await app.db
      .select()
      .from(campoMembers)
      .where(eq(campoMembers.campoId, campo.id));
    expect(members).toHaveLength(2);
  });

  it('404 si el campo está oculto, borrado o no existe', async () => {
    const { other, campo } = await setup();
    await app.db.update(campos).set({ hidden: true }).where(eq(campos.id, campo.id));
    expect((await request(other, campo.id)).statusCode).toBe(404);
    await app.db
      .update(campos)
      .set({ hidden: false, deletedAt: clock.now() })
      .where(eq(campos.id, campo.id));
    expect((await request(other, campo.id)).statusCode).toBe(404);
    expect((await request(other, '00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
  });

  it('401 sin sesión', async () => {
    const { campo } = await setup();
    const res = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${campo.id}/access-requests`,
      payload: {},
    });
    expect(res.statusCode).toBe(401);
  });

  it('429 a partir de la solicitud 21 en 24 horas', async () => {
    const { other, campo } = await setup();
    const owner2 = await createUser(app);
    for (let i = 0; i < 20; i++) {
      const c = await createCampo(app, owner2);
      expect((await request(other, c.id)).statusCode).toBe(201);
    }
    expect((await request(other, campo.id)).statusCode).toBe(429);
    clock.advance(25 * 3600 * 1000);
    expect((await request(other, campo.id)).statusCode).toBe(201);
  });
});

describe('listar pendientes', () => {
  it('solo el responsable', async () => {
    const { owner, other, campo } = await setup();
    await request(other, campo.id);
    const asOwner = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/access-requests?status=pending`,
      cookie: await loginAs(app, owner),
    });
    expect(asOwner.statusCode).toBe(200);
    expect(asOwner.json().items).toHaveLength(1);
    expect(asOwner.json().items[0].solicitante.nombre).toBe('Ana');
    const asOther = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/access-requests`,
      cookie: await loginAs(app, other),
    });
    expect(asOther.statusCode).toBe(403);
  });
});

describe('decisión', () => {
  it('aprobar: crea el membership (lector 30 días por defecto), notifica, encola y registra', async () => {
    const { owner, other, campo } = await setup();
    const id = (await request(other, campo.id)).json().id;
    jobsOf(app).clear();
    const res = await decide(owner, id, { decision: 'approve' });
    expect(res.statusCode).toBe(200);
    const [m] = await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id));
    expect(m!.role).toBe('lector');
    expect(m!.expiresAt!.getTime()).toBe(clock.now().getTime() + 30 * DAY);
    expect(m!.grantedBy).toBe(owner.id);
    const n = await app.db.select().from(notifications).where(eq(notifications.userId, other.id));
    expect(n[0]!.type).toBe('access_decided');
    const emails = jobsOf(app).enqueued<{
      template: string;
      to: string;
      data: Record<string, unknown>;
    }>('send_email');
    expect(emails[0]!.data).toMatchObject({
      template: 'access_decided',
      to: other.email,
      data: { campoName: campo.name, decision: 'approve', role: 'lector' },
    });
    await flush();
    expect((await app.db.select().from(usageEvents)).map((e) => e.type)).toContain(
      'acceso_aprobado',
    );
  });

  it('editor sin vencimiento con expiresInDays null', async () => {
    const { owner, other, campo } = await setup();
    const id = (await request(other, campo.id)).json().id;
    await decide(owner, id, { decision: 'approve', role: 'editor', expiresInDays: null });
    const [m] = await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id));
    expect(m).toMatchObject({ role: 'editor', expiresAt: null });
  });

  it('rechazar: no crea membership y avisa', async () => {
    const { owner, other, campo } = await setup();
    const id = (await request(other, campo.id)).json().id;
    const res = await decide(owner, id, { decision: 'reject' });
    expect(res.statusCode).toBe(200);
    expect(
      await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id)),
    ).toHaveLength(0);
    const emails = jobsOf(app).enqueued<{ data: { data: { decision: string } } }>('send_email');
    expect((emails.at(-1)!.data as never as { data: { decision: string } }).data.decision).toBe(
      'reject',
    );
  });

  it('403 si no es responsable; 409 si ya fue decidida; 404 si no existe', async () => {
    const { owner, other, campo } = await setup();
    const editor = await createUser(app);
    await addMember(app, campo, editor, 'editor');
    const id = (await request(other, campo.id)).json().id;
    expect((await decide(editor, id, { decision: 'approve' })).statusCode).toBe(403);
    expect((await decide(other, id, { decision: 'approve' })).statusCode).toBe(403);
    expect((await decide(owner, id, { decision: 'reject' })).statusCode).toBe(200);
    expect((await decide(owner, id, { decision: 'approve' })).statusCode).toBe(409);
    expect(
      (await decide(owner, '00000000-0000-4000-8000-000000000000', { decision: 'approve' }))
        .statusCode,
    ).toBe(404);
  });
});

describe('cancelar', () => {
  it('el solicitante cancela; otro usuario recibe 404; ya cancelada 409', async () => {
    const { owner, other, campo } = await setup();
    const id = (await request(other, campo.id)).json().id;
    const del = (u: { id: string }) => async () =>
      inject(app, {
        method: 'DELETE',
        url: `/v1/access-requests/${id}`,
        cookie: await loginAs(app, u),
      });
    expect((await del(owner)()).statusCode).toBe(404);
    const ok = await del(other)();
    expect(ok.statusCode).toBe(200);
    expect(ok.json().status).toBe('cancelled');
    expect((await del(other)()).statusCode).toBe(409);
    // se puede volver a pedir
    expect((await request(other, campo.id)).statusCode).toBe(201);
  });
});

describe('por token', () => {
  async function pending() {
    const s = await setup();
    const res = await request(s.other, s.campo.id, 'Hola');
    const token = (
      jobsOf(app).enqueued<never>('send_email')[0]!.data as { data: { token: string } }
    ).data.token;
    return { ...s, id: res.json().id as string, token };
  }
  const post = (path: string, payload: object) =>
    inject(app, { method: 'POST', url: `/v1/access-requests/${path}`, payload });

  it('preview no consume el token y no requiere sesión', async () => {
    const { token, campo } = await pending();
    for (let i = 0; i < 2; i++) {
      const res = await post('preview-by-token', { token });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        solicitante: { nombre: 'Ana', actividad: 'agronomo' },
        campo: { id: campo.id, name: campo.name },
        message: 'Hola',
      });
    }
  });

  it('aprueba como lector (30 días por defecto) sin sesión; reusar el token da 400', async () => {
    const { token, other, id } = await pending();
    const res = await post('decide-by-token', { token, decision: 'approve' });
    expect(res.statusCode).toBe(200);
    const [m] = await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id));
    expect(m!.role).toBe('lector');
    expect(m!.expiresAt!.getTime()).toBe(clock.now().getTime() + 30 * DAY);
    const [r] = await app.db.select().from(accessRequests).where(eq(accessRequests.id, id));
    expect(r!.status).toBe('approved');
    expect(r!.decisionTokenHash).toBeNull();
    expect((await post('decide-by-token', { token, decision: 'approve' })).statusCode).toBe(400);
    expect((await post('preview-by-token', { token })).statusCode).toBe(400);
    await flush();
    expect((await app.db.select().from(usageEvents)).map((e) => e.type)).toContain(
      'acceso_aprobado',
    );
  });

  it('aprueba sin vencimiento con expiresInDays null; el rol del cuerpo se ignora', async () => {
    const { token, other } = await pending();
    const res = await post('decide-by-token', {
      token,
      decision: 'approve',
      expiresInDays: null,
      role: 'editor',
    });
    expect(res.statusCode).toBe(200);
    const [m] = await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id));
    expect(m).toMatchObject({ role: 'lector', expiresAt: null });
  });

  it('rechaza', async () => {
    const { token, other } = await pending();
    expect((await post('decide-by-token', { token, decision: 'reject' })).statusCode).toBe(200);
    expect(
      await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id)),
    ).toHaveLength(0);
  });

  it('vencido (más de 7 días) → 400', async () => {
    const { token } = await pending();
    clock.advance(7 * DAY + 1000);
    expect((await post('decide-by-token', { token, decision: 'approve' })).statusCode).toBe(400);
    expect((await post('preview-by-token', { token })).statusCode).toBe(400);
  });

  it('token desconocido → 400', async () => {
    await pending();
    expect(
      (await post('decide-by-token', { token: 'x'.repeat(43), decision: 'approve' })).statusCode,
    ).toBe(400);
  });

  it('ya decidida en la app → 409', async () => {
    const { token, owner, id } = await pending();
    await decide(owner, id, { decision: 'reject' });
    expect((await post('decide-by-token', { token, decision: 'approve' })).statusCode).toBe(409);
    expect((await post('preview-by-token', { token })).statusCode).toBe(409);
  });

  it('no baja de editor a lector cuando es una extensión', async () => {
    const { token, other, campo } = await pending();
    await addMember(app, campo, other, 'editor', new Date(clock.now().getTime() + 2 * DAY));
    await post('decide-by-token', { token, decision: 'approve' });
    const [m] = await app.db.select().from(campoMembers).where(eq(campoMembers.userId, other.id));
    expect(m!.role).toBe('editor');
    expect(m!.expiresAt!.getTime()).toBe(clock.now().getTime() + 30 * DAY);
  });
});
