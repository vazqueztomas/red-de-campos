import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notifications } from '../../src/db/schema';
import { registerExpiryCron } from '../../src/modules/vencimientos';
import { addMember, createCampo, createUser } from '../factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from '../helpers';

const DAY = 86_400_000;
const SECRET = 'cron-secret-de-prueba-1234';

describe('GET /v1/cron/daily', () => {
  const clock = createTestClock('2027-03-01T11:00:00.000Z');
  let app: Awaited<ReturnType<typeof buildTestApp>>;
  beforeAll(async () => {
    app = await buildTestApp({ clock, config: { CRON_SECRET: SECRET } });
    await registerExpiryCron(app);
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb(app.db);
    jobsOf(app).clear();
  });

  const call = (authorization?: string) =>
    app.inject({
      method: 'GET',
      url: '/v1/cron/daily',
      headers: authorization ? { authorization } : {},
    });

  it('401 sin header o con un secreto equivocado', async () => {
    for (const h of [undefined, 'Bearer otro-secreto-cualquiera', SECRET, `Bearer ${SECRET}x`]) {
      const res = await call(h);
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('unauthorized');
    }
    expect(await app.db.select().from(notifications)).toHaveLength(0);
  });

  it('con el secreto correcto corre el aviso de vencimientos', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const u = await createUser(app);
    await addMember(app, campo, u, 'lector', new Date(clock.now().getTime() + 3.5 * DAY));

    const res = await call(`Bearer ${SECRET}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, scheduled: 1, scheduledFailed: 0 });
    const rows = await app.db.select().from(notifications);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: u.id, type: 'access_expiring' });
    expect(jobsOf(app).enqueued('send_email')).toHaveLength(1);
  });

  it('401 si CRON_SECRET no está configurado', async () => {
    const other = await buildTestApp({ clock });
    try {
      const res = await other.inject({
        method: 'GET',
        url: '/v1/cron/daily',
        headers: { authorization: 'Bearer undefined' },
      });
      expect(res.statusCode).toBe(401);
    } finally {
      await other.close();
    }
  });
});
