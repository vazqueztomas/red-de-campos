import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campoMembers, jobs, notifications, pushSubscriptions } from '../../src/db/schema';
import { notify } from '../../src/modules/notifications/notify';
import type { SendPushJob } from '../../src/modules/push/enqueue';
import {
  enqueuePush,
  registerPush,
  runPronosticoAvisos,
  SEND_PUSH,
} from '../../src/modules/push/register';
import type { PushSender, SendResult } from '../../src/modules/push/sender';
import { deliverPush } from '../../src/modules/push/service';
import type { ForecastProvider } from '../../src/modules/recorrido/providers';
import { runExpiryNotices } from '../../src/modules/vencimientos';
import { addMember, createCampo, createUser, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from '../helpers';

const DAY = 86_400_000;
const VAPID = {
  VAPID_PUBLIC_KEY: 'BPublicKeyDePrueba'.padEnd(40, 'x'),
  VAPID_PRIVATE_KEY: 'k'.repeat(30),
};
const SUB = (n = 1) => ({
  endpoint: `https://push.example.com/send/${n}`,
  keys: { p256dh: 'p256dh-de-prueba', auth: 'auth-de-prueba' },
});

function fakeSender(result: (endpoint: string) => SendResult = () => ({ ok: true })) {
  const sent: Array<{ endpoint: string; payload: Record<string, unknown> }> = [];
  const sender: PushSender = {
    publicKey: VAPID.VAPID_PUBLIC_KEY,
    async send(t, payload) {
      const r = result(t.endpoint);
      if (r.ok) sent.push({ endpoint: t.endpoint, payload: JSON.parse(payload) });
      return r;
    },
  };
  return { sender, sent };
}

const clock = createTestClock('2027-03-01T11:00:00.000Z');
const rain = (mm: number): ForecastProvider => ({
  id: 'fake',
  fuente: { nombre: 'Fake', url: 'https://example.com', licencia: 'CC0' },
  celdaDe: (p) => p,
  fetch: async () => {
    const t0 = clock.now().getTime() - 3 * 3_600_000;
    return Array.from({ length: 20 }, (_, i) => ({
      t: new Date(t0 + i * 6 * 3_600_000).toISOString(),
      mm: i === 0 ? mm : 0,
    }));
  },
});

describe('avisos push', () => {
  let app: Awaited<ReturnType<typeof buildTestApp>>;
  beforeAll(async () => {
    app = await buildTestApp({
      clock,
      config: VAPID,
      deps: { recorrido: { routing: null, forecast: rain(12) } },
    });
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb(app.db);
    jobsOf(app).clear();
  });

  const pushJobs = async () =>
    (await app.db.select().from(jobs).where(eq(jobs.name, SEND_PUSH))).map(
      (j) => j.data as SendPushJob,
    );
  const addDevice = async (userId: string, n = 1) =>
    app.db.insert(pushSubscriptions).values({
      userId,
      endpoint: SUB(n).endpoint,
      p256dh: 'p',
      auth: 'a',
    });

  describe('API', () => {
    it('requiere sesión', async () => {
      for (const [method, url] of [
        ['GET', '/v1/push'],
        ['POST', '/v1/push/subscribe'],
        ['POST', '/v1/push/unsubscribe'],
        ['PUT', '/v1/push/preferences'],
      ] as const) {
        expect((await inject(app, { method, url, payload: {} })).statusCode).toBe(401);
      }
    });

    it('alta idempotente, preferencias y baja', async () => {
      const u = await createUser(app);
      const cookie = await loginAs(app, u);
      const state = (await inject(app, { method: 'GET', url: '/v1/push', cookie })).json();
      expect(state).toMatchObject({
        configured: true,
        publicKey: VAPID.VAPID_PUBLIC_KEY,
        devices: 0,
      });
      expect(state.groups).toEqual({
        solicitudes: true,
        accesos: true,
        lluvia: true,
        pronostico: true,
        recordatorios: true,
      });

      for (let i = 0; i < 2; i++) {
        const r = await inject(app, {
          method: 'POST',
          url: '/v1/push/subscribe',
          cookie,
          payload: SUB(),
        });
        expect(r.statusCode).toBe(200);
        expect(r.json().devices).toBe(1);
      }
      const prefs = await inject(app, {
        method: 'PUT',
        url: '/v1/push/preferences',
        cookie,
        payload: { lluvia: false },
      });
      expect(prefs.json().groups).toMatchObject({ lluvia: false, accesos: true });

      const off = await inject(app, {
        method: 'POST',
        url: '/v1/push/unsubscribe',
        cookie,
        payload: { endpoint: SUB().endpoint },
      });
      expect(off.json().devices).toBe(0);
    });

    it('rechaza endpoints que no son https y grupos desconocidos', async () => {
      const cookie = await loginAs(app, await createUser(app));
      const bad = { ...SUB(), endpoint: 'http://push.example.com/x' };
      expect(
        (await inject(app, { method: 'POST', url: '/v1/push/subscribe', cookie, payload: bad }))
          .statusCode,
      ).toBe(400);
      expect(
        (
          await inject(app, {
            method: 'PUT',
            url: '/v1/push/preferences',
            cookie,
            payload: { otro: true },
          })
        ).statusCode,
      ).toBe(400);
    });

    it('un endpoint no se comparte entre cuentas: queda en la última que lo registró', async () => {
      const a = await createUser(app);
      const b = await createUser(app);
      await inject(app, {
        method: 'POST',
        url: '/v1/push/subscribe',
        cookie: await loginAs(app, a),
        payload: SUB(),
      });
      await inject(app, {
        method: 'POST',
        url: '/v1/push/subscribe',
        cookie: await loginAs(app, b),
        payload: SUB(),
      });
      const rows = await app.db.select().from(pushSubscriptions);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.userId).toBe(b.id);
    });

    it('sin claves VAPID: configured=false y 503 al suscribir', async () => {
      const bare = await buildTestApp({ clock });
      const cookie = await loginAs(bare, await createUser(bare));
      expect((await inject(bare, { method: 'GET', url: '/v1/push', cookie })).json()).toMatchObject(
        {
          configured: false,
          publicKey: null,
        },
      );
      const r = await inject(bare, {
        method: 'POST',
        url: '/v1/push/subscribe',
        cookie,
        payload: SUB(),
      });
      expect(r.statusCode).toBe(503);
      await bare.close();
    });
  });

  describe('notify() → send_push', () => {
    it('sin dispositivos no encola push; con uno sí, con texto mínimo', async () => {
      const u = await createUser(app);
      await notify(app.db, u.id, 'access_requested', {
        campoId: 'c1',
        campoName: 'La Esperanza',
        solicitanteNombre: 'Ana',
      });
      expect(await pushJobs()).toHaveLength(0);

      await addDevice(u.id);
      await notify(
        app.db,
        u.id,
        'access_requested',
        {
          campoId: 'c1',
          campoName: 'La Esperanza',
          solicitanteNombre: 'Ana',
          telefono: '1155551234',
        },
        'k1',
      );
      const [job] = await pushJobs();
      expect(job).toMatchObject({
        userId: u.id,
        type: 'access_requested',
        title: 'Nueva solicitud de acceso',
        body: 'Ana pide acceso a La Esperanza',
        url: '/campos/c1/accesos',
      });
      expect(JSON.stringify(job)).not.toContain('1155551234');
    });

    it('una notificación deduplicada no repite el push', async () => {
      const u = await createUser(app);
      await addDevice(u.id);
      await notify(app.db, u.id, 'access_expiring', { campoId: 'c', campoName: 'X' }, 'dup');
      await notify(app.db, u.id, 'access_expiring', { campoId: 'c', campoName: 'X' }, 'dup');
      expect(await pushJobs()).toHaveLength(1);
    });

    it('enqueuePush con dedupeKey no duplica y acepta runAt', async () => {
      const u = await createUser(app);
      const msg = { title: 'Cargá la lluvia', body: 'Recordatorio', url: '/' };
      const runAt = new Date(clock.now().getTime() + 3_600_000);
      await enqueuePush(app.db, u.id, 'recordatorio_lluvia', msg, { dedupeKey: 'r:1', runAt });
      await enqueuePush(app.db, u.id, 'recordatorio_lluvia', msg, { dedupeKey: 'r:1', runAt });
      const rows = await app.db.select().from(jobs).where(eq(jobs.name, SEND_PUSH));
      expect(rows).toHaveLength(1);
      expect(rows[0]!.runAt.getTime()).toBe(runAt.getTime());
    });
  });

  describe('entrega', () => {
    const job = (userId: string, type = 'access_decided'): SendPushJob => ({
      userId,
      type,
      title: 'T',
      body: 'B',
      url: '/x',
      tag: 'g',
    });

    it('manda a todos los dispositivos', async () => {
      const u = await createUser(app);
      await addDevice(u.id, 1);
      await addDevice(u.id, 2);
      const { sender, sent } = fakeSender();
      const r = await deliverPush(app.db, sender, job(u.id), clock.now());
      expect(r.sent).toBe(2);
      expect(sent[0]!.payload).toEqual({ title: 'T', body: 'B', url: '/x', tag: 'g' });
    });

    it('respeta el grupo apagado', async () => {
      const u = await createUser(app);
      await addDevice(u.id);
      await inject(app, {
        method: 'PUT',
        url: '/v1/push/preferences',
        cookie: await loginAs(app, u),
        payload: { accesos: false },
      });
      const { sender, sent } = fakeSender();
      expect(await deliverPush(app.db, sender, job(u.id), clock.now())).toEqual({
        sent: 0,
        skipped: 'preference',
      });
      expect(sent).toHaveLength(0);
      // otro grupo sigue prendido
      expect(
        (await deliverPush(app.db, sender, job(u.id, 'access_requested'), clock.now())).sent,
      ).toBe(1);
    });

    it('no manda a cuentas demo ni suspendidas', async () => {
      const demo = await createUser(app, { email: 'responsable@demo.tranquera.invalid' });
      const susp = await createUser(app);
      await addDevice(demo.id, 1);
      await addDevice(susp.id, 2);
      await app.db.execute(
        (await import('drizzle-orm'))
          .sql`UPDATE users SET suspended_at = now() WHERE id = ${susp.id}`,
      );
      const { sender, sent } = fakeSender();
      expect((await deliverPush(app.db, sender, job(demo.id), clock.now())).sent).toBe(0);
      expect((await deliverPush(app.db, sender, job(susp.id), clock.now())).sent).toBe(0);
      expect(sent).toHaveLength(0);
    });

    it('borra el dispositivo si el servicio dice 410', async () => {
      const u = await createUser(app);
      await addDevice(u.id, 1);
      await addDevice(u.id, 2);
      const { sender } = fakeSender((e) =>
        e.endsWith('/1') ? { ok: false, gone: true, error: 'Gone' } : { ok: true },
      );
      expect((await deliverPush(app.db, sender, job(u.id), clock.now())).sent).toBe(1);
      const left = await app.db.select().from(pushSubscriptions);
      expect(left.map((s) => s.endpoint)).toEqual([SUB(2).endpoint]);
    });

    it('falla transitoria total: tira (reintento), suma fallas y a la 5.ª descarta', async () => {
      const u = await createUser(app);
      await addDevice(u.id);
      const { sender } = fakeSender(() => ({ ok: false, gone: false, error: 'timeout' }));
      for (let i = 1; i <= 4; i++) {
        await expect(deliverPush(app.db, sender, job(u.id), clock.now())).rejects.toThrow('push');
        const [s] = await app.db.select().from(pushSubscriptions);
        expect(s!.failures).toBe(i);
      }
      await expect(deliverPush(app.db, sender, job(u.id), clock.now())).rejects.toThrow();
      expect(await app.db.select().from(pushSubscriptions)).toHaveLength(0);
    });

    it('registerPush procesa send_push con la cola', async () => {
      const u = await createUser(app);
      await addDevice(u.id);
      const { sender, sent } = fakeSender();
      await registerPush(app, { sender });
      await jobsOf(app).enqueue(SEND_PUSH, job(u.id));
      await jobsOf(app).runPending(SEND_PUSH);
      expect(sent).toHaveLength(1);
      expect(
        jobsOf(app)
          .scheduled()
          .map((s) => s.name),
      ).toContain('push_pronostico');
    });
  });

  describe('lluvia cargada', () => {
    it('avisa al resto con acceso vigente, no a quien la cargó, y una vez por día', async () => {
      const owner = await createUser(app);
      const lector = await createUser(app);
      const vencido = await createUser(app);
      const campo = await createCampo(app, owner);
      await addMember(app, campo, lector, 'lector');
      await addMember(app, campo, vencido, 'lector', new Date(clock.now().getTime() - DAY));
      await addDevice(lector.id);
      const cookie = await loginAs(app, owner);
      const put = (id: string) =>
        inject(app, {
          method: 'PUT',
          url: `/v1/campos/${campo.id}/lluvias/${id}`,
          cookie,
          payload: { fecha: '2027-03-01', mm: 18.5 },
        });
      expect((await put('11111111-1111-4111-8111-111111111111')).statusCode).toBe(200);

      const rows = await app.db
        .select()
        .from(notifications)
        .where(eq(notifications.type, 'lluvia_cargada'));
      expect(rows.map((r) => r.userId)).toEqual([lector.id]);
      expect(rows[0]!.payload).toMatchObject({ campoId: campo.id, mm: 18.5 });
      const [push] = await pushJobs();
      expect(push).toMatchObject({
        userId: lector.id,
        type: 'lluvia_cargada',
        body: 'Se cargaron 18.5 mm',
      });

      // otra lluvia el mismo día: no se repite
      await inject(app, {
        method: 'PUT',
        url: `/v1/campos/${campo.id}/lluvias/22222222-2222-4222-8222-222222222222`,
        cookie,
        payload: { fecha: '2027-02-28', mm: 5 },
      });
      expect(
        await app.db.select().from(notifications).where(eq(notifications.type, 'lluvia_cargada')),
      ).toHaveLength(1);
    });
  });

  describe('avisos programados', () => {
    it('vencimiento: aviso a 3 días y recordatorio a 1 día, cada uno una vez', async () => {
      const owner = await createUser(app);
      const guest = await createUser(app);
      const campo = await createCampo(app, owner);
      await addDevice(guest.id);
      await addMember(app, campo, guest, 'lector', new Date(clock.now().getTime() + 3.5 * DAY));
      expect(await runExpiryNotices(app)).toMatchObject({ notified: 1 });
      expect(await runExpiryNotices(app)).toMatchObject({ notified: 0 });

      clock.advance(2 * DAY); // faltan 1,5 días
      expect(await runExpiryNotices(app)).toMatchObject({ notified: 1 });
      expect(await runExpiryNotices(app)).toMatchObject({ notified: 0 });
      clock.set('2027-03-01T11:00:00.000Z');
      const exp = await app.db
        .select()
        .from(notifications)
        .where(eq(notifications.type, 'access_expiring'));
      expect(exp).toHaveLength(2);
      expect(await pushJobs()).toHaveLength(2);
    });

    it('pronóstico: resumen diario solo con ≥10 mm, a quien activó avisos y no lo apagó', async () => {
      const owner = await createUser(app);
      const guest = await createUser(app);
      const sinPush = await createUser(app);
      const apagado = await createUser(app);
      const campo = await createCampo(app, owner);
      for (const u of [guest, sinPush, apagado]) await addMember(app, campo, u, 'lector');
      await addDevice(owner.id, 1);
      await addDevice(guest.id, 2);
      await addDevice(apagado.id, 3);
      await inject(app, {
        method: 'PUT',
        url: '/v1/push/preferences',
        cookie: await loginAs(app, apagado),
        payload: { pronostico: false },
      });

      const r = await runPronosticoAvisos(app);
      expect(r.notified).toBe(2);
      const rows = await app.db
        .select()
        .from(notifications)
        .where(eq(notifications.type, 'pronostico_lluvia'));
      expect(rows.map((n) => n.userId).sort()).toEqual([owner.id, guest.id].sort());
      expect(rows[0]!.payload).toMatchObject({ campos: [{ campoId: campo.id, mm3d: 12 }] });
      // mismo día: no se repite
      expect((await runPronosticoAvisos(app)).notified).toBe(0);
      const jobsData = await pushJobs();
      expect(jobsData.every((j) => j.url === '/recorrido')).toBe(true);
      // un acceso vencido deja de recibir
      await app.db
        .update(campoMembers)
        .set({ expiresAt: new Date(clock.now().getTime() - 1000) })
        .where(and(eq(campoMembers.campoId, campo.id), eq(campoMembers.userId, guest.id)));
      clock.advance(DAY);
      expect((await runPronosticoAvisos(app)).notified).toBe(1);
      clock.set('2027-03-01T11:00:00.000Z');
    });
  });
});
