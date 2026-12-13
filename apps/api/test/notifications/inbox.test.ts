import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notifications } from '../../src/db/schema';
import { notify } from '../../src/modules/notifications/notify';
import { createUser, inject, loginAs } from '../factories';
import { buildTestApp, resetDb } from '../helpers';

describe('bandeja de notificaciones', () => {
  let app: Awaited<ReturnType<typeof buildTestApp>>;
  beforeAll(async () => {
    app = await buildTestApp();
  });
  afterAll(async () => app.close());
  beforeEach(async () => resetDb(app.db));

  async function setup() {
    const me = await createUser(app);
    const other = await createUser(app);
    const cookie = await loginAs(app, me);
    await notify(app.db, me.id, 'access_requested', { n: 1 });
    await notify(app.db, me.id, 'access_decided', { n: 2 });
    await notify(app.db, me.id, 'access_expiring', { n: 3 });
    await notify(app.db, other.id, 'access_requested', { n: 99 });
    return { me, other, cookie };
  }

  it('requiere sesión', async () => {
    expect((await inject(app, { method: 'GET', url: '/v1/notifications' })).statusCode).toBe(401);
    const r = await inject(app, {
      method: 'POST',
      url: '/v1/notifications/read',
      payload: { all: true },
    });
    expect(r.statusCode).toBe(401);
  });

  it('lista solo las propias, la más nueva primero, con unreadCount', async () => {
    const { cookie } = await setup();
    const res = await inject(app, { method: 'GET', url: '/v1/notifications', cookie });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.items).toHaveLength(3);
    expect(body.unreadCount).toBe(3);
    expect(body.items.map((i: { payload: { n: number } }) => i.payload.n)).not.toContain(99);
    expect(body.items[0]).toMatchObject({ readAt: null });
  });

  it('marca por ids, filtra unread=true y no toca las de otro usuario', async () => {
    const { cookie, other } = await setup();
    const list = (await inject(app, { method: 'GET', url: '/v1/notifications', cookie })).json();
    const [first, second] = list.items;
    const mark = await inject(app, {
      method: 'POST',
      url: '/v1/notifications/read',
      cookie,
      payload: { ids: [first.id] },
    });
    expect(mark.json()).toEqual({ updated: 1 });
    const unread = (
      await inject(app, { method: 'GET', url: '/v1/notifications?unread=true', cookie })
    ).json();
    expect(unread.items.map((i: { id: string }) => i.id)).toEqual(
      list.items.slice(1).map((i: { id: string }) => i.id),
    );
    expect(unread.unreadCount).toBe(2);

    // ids ajenos: no se marcan
    const [theirs] = await app.db.select().from(notifications);
    const foreign = (await app.db.select().from(notifications)).find((n) => n.userId === other.id)!;
    const r = await inject(app, {
      method: 'POST',
      url: '/v1/notifications/read',
      cookie,
      payload: { ids: [foreign.id, second.id] },
    });
    expect(r.json()).toEqual({ updated: 1 });
    expect(theirs).toBeDefined();
    const after = (await app.db.select().from(notifications)).find((n) => n.id === foreign.id)!;
    expect(after.readAt).toBeNull();
  });

  it('all: true marca todas las propias', async () => {
    const { cookie, other } = await setup();
    const r = await inject(app, {
      method: 'POST',
      url: '/v1/notifications/read',
      cookie,
      payload: { all: true },
    });
    expect(r.json()).toEqual({ updated: 3 });
    const res = (
      await inject(app, { method: 'GET', url: '/v1/notifications?unread=true', cookie })
    ).json();
    expect(res.items).toEqual([]);
    expect(res.unreadCount).toBe(0);
    const otherCookie = await loginAs(app, other);
    const o = (
      await inject(app, { method: 'GET', url: '/v1/notifications', cookie: otherCookie })
    ).json();
    expect(o.unreadCount).toBe(1);
  });

  it('valida el body', async () => {
    const { cookie } = await setup();
    for (const payload of [{}, { ids: [] }, { ids: ['x'] }, { all: false }]) {
      const r = await inject(app, {
        method: 'POST',
        url: '/v1/notifications/read',
        cookie,
        payload,
      });
      expect(r.statusCode).toBe(400);
    }
  });
});
