import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/db/client';
import { jobs as jobsTable } from '../../src/db/schema';
import { createDbJobs, type DbJobsOptions, LOCK_MS } from '../../src/modules/jobs/db';
import { registerWorkers } from '../../src/modules/jobs/workers';
import { createConsoleMailer } from '../../src/modules/mailer';
import { createTestClock, getTestDb, resetDb } from '../helpers';

const SEC = 1000;

describe('cola de jobs sobre la tabla jobs (Postgres real)', () => {
  let db: Db;
  const clock = createTestClock('2027-03-01T12:00:00.000Z');
  const errors: unknown[] = [];
  const make = (o: Partial<DbJobsOptions> = {}) =>
    createDbJobs({ db, clock, retryDelayMs: 10 * SEC, onError: (e) => errors.push(e), ...o });
  const rows = (name: string) => db.select().from(jobsTable).where(eq(jobsTable.name, name));

  beforeAll(async () => {
    ({ db } = await getTestDb());
  });
  beforeEach(async () => {
    await resetDb(db);
    errors.length = 0;
    clock.set('2027-03-01T12:00:00.000Z');
  });

  it('procesa un job encolado', async () => {
    const jobs = make();
    const seen: unknown[] = [];
    await jobs.work('t_basic', async (d) => {
      seen.push(d);
    });
    await jobs.enqueue('t_basic', { n: 1 });
    expect(await jobs.processDue()).toEqual({ processed: 1, done: 1, retried: 0, failed: 0 });
    expect(seen).toEqual([{ n: 1 }]);
    const [row] = await rows('t_basic');
    expect(row).toMatchObject({ status: 'done', attempts: 1, maxAttempts: 4 });
    expect(row!.completedAt).toEqual(clock.now());
    expect(await jobs.processDue()).toMatchObject({ processed: 0 });
  });

  it('respeta startAfter y no toma colas sin handler', async () => {
    const jobs = make();
    await jobs.enqueue('t_sin_handler', {});
    await jobs.work('t_later', async () => {});
    await jobs.enqueue('t_later', {}, { startAfter: 60 });
    expect(await jobs.processDue()).toMatchObject({ processed: 0 });
    clock.advance(60 * SEC);
    expect(await jobs.processDue()).toMatchObject({ processed: 1, done: 1 });
    expect((await rows('t_sin_handler'))[0]!.status).toBe('pending');
  });

  it('reintenta con backoff exponencial y a la tercera se completa', async () => {
    const jobs = make();
    let attempts = 0;
    await jobs.work('t_retry', async () => {
      attempts++;
      if (attempts < 3) throw new Error('falla transitoria');
    });
    await jobs.enqueue('t_retry', {});
    const t0 = clock.now().getTime();

    expect(await jobs.processDue()).toMatchObject({ processed: 1, retried: 1 });
    let [row] = await rows('t_retry');
    expect(row).toMatchObject({ status: 'pending', attempts: 1 });
    expect(row!.lastError).toContain('falla transitoria');
    expect(row!.runAt.getTime()).toBe(t0 + 10 * SEC);

    clock.advance(9 * SEC);
    expect(await jobs.processDue()).toMatchObject({ processed: 0 });
    clock.advance(1 * SEC);
    expect(await jobs.processDue()).toMatchObject({ processed: 1, retried: 1 });
    [row] = await rows('t_retry');
    expect(row!.runAt.getTime()).toBe(clock.now().getTime() + 20 * SEC);

    clock.advance(20 * SEC);
    expect(await jobs.processDue()).toMatchObject({ processed: 1, done: 1 });
    expect(attempts).toBe(3);
    [row] = await rows('t_retry');
    expect(row).toMatchObject({ status: 'done', attempts: 3 });
  });

  it('tras 1 intento + 3 reintentos queda failed', async () => {
    const jobs = make();
    let attempts = 0;
    await jobs.work('t_giveup', async () => {
      attempts++;
      throw new Error('siempre falla');
    });
    await jobs.enqueue('t_giveup', {});
    for (let i = 0; i < 6; i++) {
      await jobs.processDue();
      clock.advance(10 * 60 * SEC);
    }
    expect(attempts).toBe(4);
    const [row] = await rows('t_giveup');
    expect(row).toMatchObject({ status: 'failed', attempts: 4 });
    expect(errors).toHaveLength(1);
  });

  it('retryLimit define max_attempts', async () => {
    const jobs = make();
    await jobs.enqueue('t_limit', {}, { retryLimit: 0 });
    expect((await rows('t_limit'))[0]!.maxAttempts).toBe(1);
  });

  it('singletonKey evita encolar dos veces el mismo trabajo lógico', async () => {
    const jobs = make();
    const seen: unknown[] = [];
    await jobs.enqueue('t_single', { n: 1 }, { singletonKey: 'k1' });
    await jobs.enqueue('t_single', { n: 2 }, { singletonKey: 'k1' });
    await jobs.enqueue('t_single', { n: 3 }, { singletonKey: 'k2' });
    await jobs.enqueue('t_single', { n: 4 });
    await jobs.work('t_single', async (d) => {
      seen.push(d);
    });
    expect(await jobs.processDue()).toMatchObject({ processed: 3, done: 3 });
    expect(seen).toHaveLength(3);
    expect(seen).not.toContainEqual({ n: 2 });
  });

  it('retoma un job running cuyo lock venció', async () => {
    const jobs = make();
    const seen: unknown[] = [];
    await jobs.work('t_stale', async (d) => {
      seen.push(d);
    });
    await db.insert(jobsTable).values({
      name: 't_stale',
      data: { n: 1 },
      status: 'running',
      attempts: 1,
      lockedUntil: new Date(clock.now().getTime() + LOCK_MS / 2),
    });
    expect(await jobs.processDue()).toMatchObject({ processed: 0 });
    clock.advance(LOCK_MS);
    expect(await jobs.processDue()).toMatchObject({ processed: 1, done: 1 });
    expect(seen).toEqual([{ n: 1 }]);
    expect((await rows('t_stale'))[0]).toMatchObject({ status: 'done', attempts: 2 });
  });

  it('dos instancias no toman el mismo job', async () => {
    const a = make();
    const b = make();
    let runs = 0;
    for (const j of [a, b])
      await j.work('t_race', async () => {
        runs++;
        await new Promise((r) => setTimeout(r, 20));
      });
    for (let i = 0; i < 10; i++) await a.enqueue('t_race', { i });
    const [ra, rb] = await Promise.all([a.processDue(), b.processDue()]);
    expect(ra.processed + rb.processed).toBe(10);
    expect(runs).toBe(10);
  });

  it('send_email de punta a punta: encola, se procesa y queda en el outbox', async () => {
    const jobs = make();
    const dir = mkdtempSync(join(tmpdir(), 'campos-outbox-'));
    await registerWorkers({ jobs, mailer: createConsoleMailer(dir) });
    await jobs.enqueue('send_email', {
      template: 'verify_email',
      to: 'ana@test.com',
      data: { nombre: 'Ana', token: 'tk' },
    });
    expect(await jobs.processDue()).toMatchObject({ done: 1 });
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    const mail = JSON.parse(readFileSync(join(dir, files[0]!), 'utf8'));
    expect(mail.links.verify).toBe('http://localhost:3000/verificar-email?token=tk');
  });

  it('con defer, procesa justo después de encolar', async () => {
    const deferred: Promise<unknown>[] = [];
    const jobs = make({ defer: (p) => deferred.push(p) });
    const seen: unknown[] = [];
    await jobs.work('t_defer', async (d) => {
      seen.push(d);
    });
    await jobs.enqueue('t_defer', { n: 1 });
    await jobs.enqueue('t_defer', { n: 2 });
    expect(deferred.length).toBeGreaterThan(0);
    await Promise.all(deferred);
    await jobs.stop();
    expect(seen).toHaveLength(2);
    expect((await rows('t_defer')).every((r) => r.status === 'done')).toBe(true);
  });

  it('el diferido reintenta en el proceso dentro del presupuesto', async () => {
    const deferred: Promise<unknown>[] = [];
    // Reloj real: el diferido espera con setTimeout hasta el `run_at` del reintento.
    const jobs = make({
      clock: { now: () => new Date() },
      retryDelayMs: 50,
      defer: (p) => deferred.push(p),
    });
    let attempts = 0;
    await jobs.work('t_defer_retry', async () => {
      attempts++;
      if (attempts < 3) throw new Error('transitorio');
    });
    await jobs.enqueue('t_defer_retry', {});
    await Promise.all(deferred);
    expect(attempts).toBe(3);
    expect((await rows('t_defer_retry'))[0]!.status).toBe('done');
  });

  it('un error del handler no rechaza el diferido ni el enqueue', async () => {
    const deferred: Promise<unknown>[] = [];
    const jobs = make({ defer: (p) => deferred.push(p), deferBudgetMs: 0 });
    await jobs.work('t_boom', async () => {
      throw new Error('boom');
    });
    await expect(jobs.enqueue('t_boom', {})).resolves.toBeUndefined();
    await expect(Promise.all(deferred)).resolves.toBeDefined();
    expect((await rows('t_boom'))[0]).toMatchObject({ status: 'pending', attempts: 1 });
  });

  it('runDaily corre los crons, procesa la cola y purga los done viejos', async () => {
    const jobs = make();
    let cronRuns = 0;
    await jobs.work('t_daily', async () => {});
    await jobs.schedule('t_cron', '0 11 * * *', async () => {
      cronRuns++;
      await jobs.enqueue('t_daily', { from: 'cron' });
    });
    await jobs.enqueue('t_daily', { n: 1 });
    await jobs.processDue();
    clock.advance(8 * 86_400_000);
    expect(await jobs.runDaily()).toEqual({
      scheduled: 1,
      scheduledFailed: 0,
      processed: 1,
      done: 1,
      retried: 0,
      failed: 0,
      purged: 1,
    });
    expect(cronRuns).toBe(1);
    const left = await rows('t_daily');
    expect(left).toHaveLength(1);
    expect(left[0]!.data).toEqual({ from: 'cron' });
  });
});
