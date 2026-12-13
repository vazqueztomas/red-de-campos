import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notifications } from '../../src/db/schema';
import {
  EXPIRY_CRON,
  EXPIRY_NOTICES,
  registerExpiryCron,
  runExpiryNotices,
} from '../../src/modules/vencimientos';
import { addMember, createCampo, createUser } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from '../helpers';

const DAY = 86_400_000;

describe('job diario de vencimientos (6.3)', () => {
  const clock = createTestClock('2027-03-01T11:00:00.000Z');
  let app: Awaited<ReturnType<typeof buildTestApp>>;
  beforeAll(async () => {
    app = await buildTestApp({ clock });
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb(app.db);
    jobsOf(app).clear();
    clock.set('2027-03-01T11:00:00.000Z');
  });

  async function setup() {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const u = await createUser(app);
    return { campo, u };
  }

  it('registra el cron 0 11 * * * y el disparo corre el aviso', async () => {
    const { campo, u } = await setup();
    await registerExpiryCron(app);
    expect(jobsOf(app).scheduled()).toEqual([{ name: EXPIRY_NOTICES, cron: '0 11 * * *' }]);
    expect(EXPIRY_CRON).toBe('0 11 * * *');
    await addMember(app, campo, u, 'lector', new Date(clock.now().getTime() + 3.5 * DAY));
    await jobsOf(app).runScheduled(EXPIRY_NOTICES);
    expect(jobsOf(app).enqueued('send_email')).toHaveLength(1);
  });

  it('avisa una sola vez aunque corra dos veces', async () => {
    const { campo, u } = await setup();
    const expires = new Date(clock.now().getTime() + 3.5 * DAY);
    await addMember(app, campo, u, 'lector', expires);

    expect(await runExpiryNotices(app)).toEqual({ found: 1, notified: 1 });
    expect(await runExpiryNotices(app)).toEqual({ found: 1, notified: 0 });

    const mails = jobsOf(app).enqueued<{ template: string; to: string; data: unknown }>(
      'send_email',
    );
    expect(mails).toHaveLength(1);
    expect(mails[0]?.data).toMatchObject({
      template: 'access_expiring',
      to: u.email,
      data: { campoName: campo.name, campoId: campo.id, expiresAt: expires.toISOString() },
    });
    const rows = await app.db.select().from(notifications);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: u.id,
      type: 'access_expiring',
      dedupeKey: `expiring:${campo.id}:${u.id}:${expires.toISOString()}`,
    });
    expect(JSON.stringify(rows[0]?.payload)).toContain('Pedí una extensión');
  });

  it('solo toma la ventana [now+3d, now+4d): ni antes, ni después, ni sin vencimiento', async () => {
    const { campo, u } = await setup();
    const now = clock.now().getTime();
    const others = [
      new Date(now + 2.9 * DAY),
      new Date(now + 4 * DAY),
      new Date(now + 10 * DAY),
      null,
    ];
    for (const exp of others) {
      const x = await createUser(app);
      await addMember(app, campo, x, 'lector', exp);
    }
    await addMember(app, campo, u, 'lector', new Date(now + 3 * DAY));
    expect(await runExpiryNotices(app)).toEqual({ found: 1, notified: 1 });
  });

  it('si se renueva a otra fecha dentro de la ventana, vuelve a avisar; al día siguiente no repite', async () => {
    const { campo, u } = await setup();
    const first = new Date(clock.now().getTime() + 3.2 * DAY);
    await addMember(app, campo, u, 'lector', first);
    await runExpiryNotices(app);
    // al día siguiente el mismo vencimiento ya salió de la ventana (<3d)
    clock.advance(DAY);
    expect(await runExpiryNotices(app)).toEqual({ found: 0, notified: 0 });
    // se extiende y entra otra vez en la ventana con otra fecha: es otro aviso
    await addMember(app, campo, u, 'lector', new Date(clock.now().getTime() + 3.5 * DAY));
    expect(await runExpiryNotices(app)).toEqual({ found: 1, notified: 1 });
    expect(jobsOf(app).enqueued('send_email')).toHaveLength(2);
  });
});
