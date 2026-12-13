import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notifications, usageEvents } from '../src/db/schema';
import { createFakeJobs } from '../src/modules/jobs';
import { createConsoleMailer } from '../src/modules/mailer';
import { notify } from '../src/modules/notifications/notify';
import { assertKeyBelongsToCampo } from '../src/modules/storage';
import { createLocalStorage } from '../src/modules/storage/local';
import { createTrack } from '../src/modules/usage/track';
import { createUser, inject } from './factories';
import { buildTestApp, getTestDb, jobsOf, readOutbox, resetDb } from './helpers';

describe('jobs fake', () => {
  it('guarda lo encolado y permite consultarlo por nombre', async () => {
    const jobs = createFakeJobs();
    await jobs.enqueue('send_email', { to: 'a@b.com' }, { retryLimit: 3 });
    await jobs.enqueue('otro', {});
    expect(jobs.enqueued('send_email')).toEqual([
      { name: 'send_email', data: { to: 'a@b.com' }, opts: { retryLimit: 3 } },
    ]);
    expect(jobs.enqueued()).toHaveLength(2);
  });

  it('runPending procesa con el handler registrado, una sola vez', async () => {
    const jobs = createFakeJobs();
    const seen: unknown[] = [];
    await jobs.work('send_email', async (d) => {
      seen.push(d);
    });
    await jobs.enqueue('send_email', { n: 1 });
    expect(await jobs.runPending()).toBe(1);
    expect(await jobs.runPending()).toBe(0);
    expect(seen).toEqual([{ n: 1 }]);
  });

  it('schedule registra el cron y runScheduled lo dispara', async () => {
    const jobs = createFakeJobs();
    let ran = 0;
    await jobs.schedule('expiring', '0 11 * * *', async () => {
      ran++;
    });
    expect(jobs.scheduled()).toEqual([{ name: 'expiring', cron: '0 11 * * *' }]);
    await jobs.runScheduled('expiring');
    expect(ran).toBe(1);
  });

  it('singletonKey evita duplicados', async () => {
    const jobs = createFakeJobs();
    await jobs.enqueue('x', {}, { singletonKey: 'k' });
    await jobs.enqueue('x', {}, { singletonKey: 'k' });
    expect(jobs.enqueued('x')).toHaveLength(1);
  });
});

describe('mailer console', () => {
  it('escribe el email como JSON en el outbox', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'mail-')), 'out');
    const mailer = createConsoleMailer(dir);
    await mailer.send('verify_email', 'x@y.com', { link: 'http://l' });
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    const mail = JSON.parse(readFileSync(join(dir, files[0]!), 'utf8'));
    expect(mail).toMatchObject({
      template: 'verify_email',
      to: 'x@y.com',
      data: { link: 'http://l' },
    });
  });
});

describe('storage local', () => {
  const dir = mkdtempSync(join(tmpdir(), 'st-'));
  const storage = createLocalStorage({ dir, apiOrigin: 'http://api', secret: 's' });

  it('putObject / deleteObject', async () => {
    await storage.putObject('campos/c1/analisis_pdf/a.pdf', Buffer.from('x'), 'application/pdf');
    expect(existsSync(storage.pathFor('campos/c1/analisis_pdf/a.pdf'))).toBe(true);
    await storage.deleteObject('campos/c1/analisis_pdf/a.pdf');
    expect(existsSync(storage.pathFor('campos/c1/analisis_pdf/a.pdf'))).toBe(false);
  });

  it('rechaza path traversal', () => {
    expect(() => storage.pathFor('../../etc/passwd')).toThrow();
  });

  it('getSignedUrl firma método y vencimiento; verifySignature lo valida', async () => {
    const url = new URL(await storage.getSignedUrl('campos/c1/x.png', { method: 'PUT' }));
    expect(url.pathname).toBe('/v1/uploads/local/campos/c1/x.png');
    const exp = Number(url.searchParams.get('exp'));
    const sig = url.searchParams.get('sig')!;
    expect(storage.verifySignature('campos/c1/x.png', 'PUT', exp, sig)).toBe(true);
    expect(storage.verifySignature('campos/c1/x.png', 'GET', exp, sig)).toBe(false);
    expect(storage.verifySignature('campos/c2/x.png', 'PUT', exp, sig)).toBe(false);
  });

  it('assertKeyBelongsToCampo', () => {
    expect(() => assertKeyBelongsToCampo('campos/c1/novedad_foto/a.png', 'c1')).not.toThrow();
    expect(() => assertKeyBelongsToCampo('campos/c2/novedad_foto/a.png', 'c1')).toThrowError(
      /campo/,
    );
    expect(() => assertKeyBelongsToCampo('campos/c1/../c2/a.png', 'c1')).toThrow();
  });
});

describe('notify / track / factories (DB)', () => {
  let h: Awaited<ReturnType<typeof getTestDb>>;
  beforeAll(async () => {
    h = await getTestDb();
  });
  afterAll(async () => {
    await h.pool.end();
  });
  beforeEach(async () => {
    await resetDb(h.db);
  });

  it('notify inserta y deduplica por dedupeKey', async () => {
    const app = await buildTestApp();
    const u = await createUser(app);
    expect(await notify(app.db, u.id, 'access_requested', { a: 1 })).toBe(true);
    expect(await notify(app.db, u.id, 'access_expiring', {}, 'k1')).toBe(true);
    expect(await notify(app.db, u.id, 'access_expiring', {}, 'k1')).toBe(false);
    const rows = await app.db.select().from(notifications).where(eq(notifications.userId, u.id));
    expect(rows).toHaveLength(2);
    await app.close();
  });

  it('notify funciona dentro de una transacción', async () => {
    const app = await buildTestApp();
    const u = await createUser(app);
    await app.db.transaction(async (tx) => {
      await notify(tx, u.id, 't', {});
    });
    expect(await app.db.select().from(notifications)).toHaveLength(1);
    await app.close();
  });

  it('track inserta el evento; si falla, no tira', async () => {
    const app = await buildTestApp();
    const u = await createUser(app);
    await app.track(u.id, null, 'busqueda');
    const rows = await app.db.select().from(usageEvents);
    expect(rows).toMatchObject([{ userId: u.id, type: 'busqueda', campoId: null }]);

    const errors: unknown[] = [];
    const broken = createTrack(app.db, { error: (...a: unknown[]) => errors.push(a) });
    await expect(
      broken('00000000-0000-0000-0000-000000000000', null, 'x'),
    ).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    await app.close();
  });

  it('createUser: verificado por defecto, normaliza el email y hashea con argon2id', async () => {
    const app = await buildTestApp();
    const a = await createUser(app, { email: 'Mayus@Test.com' });
    const b = await createUser(app, { verified: false, isAdmin: true });
    expect(a.email).toBe('mayus@test.com');
    expect(a.emailVerifiedAt).not.toBeNull();
    expect(a.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(b.emailVerifiedAt).toBeNull();
    expect(b.isAdmin).toBe(true);
    await app.close();
  });

  it('inject agrega el header CSRF', async () => {
    const app = await buildTestApp({
      setup(a) {
        a.post('/t/echo', async (req) => ({ csrf: req.headers['x-requested-with'] }));
      },
    });
    const res = await inject(app, { method: 'POST', url: '/t/echo' });
    expect(res.json()).toEqual({ csrf: 'campos' });
    await app.close();
  });

  it('buildTestApp expone jobs fake y outbox vacío', async () => {
    const app = await buildTestApp();
    expect(jobsOf(app).enqueued()).toEqual([]);
    expect(readOutbox(app)).toEqual([]);
    await app.mailer.send('verify_email', 'a@b.com', {});
    expect(readOutbox(app)).toHaveLength(1);
    await app.close();
  });
});
