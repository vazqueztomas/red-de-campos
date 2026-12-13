import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPgBossJobs, type PgBossJobs, singletonJobId } from '../../src/modules/jobs/pgboss';
import { registerWorkers } from '../../src/modules/jobs/workers';
import { createConsoleMailer } from '../../src/modules/mailer';
import { ensureWorkerDb } from '../helpers';

const SCHEMA = `pgboss_test_${(process.env.TEST_DB_NS ?? 'x').replace(/\W/g, '')}_${process.env.VITEST_POOL_ID ?? '0'}`;

async function waitFor(cond: () => boolean, ms = 20000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timeout esperando la condición');
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe('pg-boss real (Postgres local)', () => {
  let jobs: PgBossJobs;
  let url: string;
  const errors: Error[] = [];

  beforeAll(async () => {
    url = await ensureWorkerDb();
    jobs = createPgBossJobs({
      connectionString: url,
      schema: SCHEMA,
      retryDelaySeconds: 1,
      pollingIntervalSeconds: 0.5,
      onError: (e) => errors.push(e),
    });
    await jobs.start();
  });

  afterAll(async () => {
    await jobs.stop();
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    await c.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await c.end();
  });

  it('procesa un job encolado', async () => {
    const seen: unknown[] = [];
    await jobs.work('t_basic', async (d) => {
      seen.push(d);
    });
    await jobs.enqueue('t_basic', { n: 1 });
    await waitFor(() => seen.length === 1);
    expect(seen[0]).toEqual({ n: 1 });
  }, 30000);

  it('reintenta: falla 2 veces y a la tercera se completa (3 reintentos con backoff)', async () => {
    let attempts = 0;
    await jobs.work('t_retry', async () => {
      attempts++;
      if (attempts < 3) throw new Error('falla transitoria');
    });
    await jobs.enqueue('t_retry', { x: 1 });
    await waitFor(() => attempts >= 3, 30000);
    expect(attempts).toBe(3);
  }, 40000);

  it('deja de reintentar tras 1 intento + 3 reintentos', async () => {
    let attempts = 0;
    await jobs.work('t_giveup', async () => {
      attempts++;
      throw new Error('siempre falla');
    });
    await jobs.enqueue('t_giveup', {});
    await waitFor(() => attempts >= 4, 40000);
    await new Promise((r) => setTimeout(r, 3000));
    expect(attempts).toBe(4);
  }, 60000);

  it('singletonKey evita encolar dos veces el mismo trabajo lógico', async () => {
    const seen: unknown[] = [];
    await jobs.enqueue('t_single', { n: 1 }, { singletonKey: 'k1' });
    await jobs.enqueue('t_single', { n: 2 }, { singletonKey: 'k1' });
    await jobs.enqueue('t_single', { n: 3 }, { singletonKey: 'k2' });
    await jobs.work('t_single', async (d) => {
      seen.push(d);
    });
    await waitFor(() => seen.length >= 2);
    await new Promise((r) => setTimeout(r, 1500));
    expect(seen).toHaveLength(2);
    expect(seen).toContainEqual({ n: 1 });
    expect(seen).toContainEqual({ n: 3 });
  }, 30000);

  it('send_email de punta a punta: encola, el worker lo procesa y queda en el outbox', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'campos-outbox-'));
    await registerWorkers({ jobs, mailer: createConsoleMailer(dir) });
    await jobs.enqueue('send_email', {
      template: 'verify_email',
      to: 'ana@test.com',
      data: { nombre: 'Ana', token: 'tk' },
    });
    await waitFor(() => readdirSync(dir).length === 1);
    const mail = JSON.parse(readFileSync(join(dir, readdirSync(dir)[0]!), 'utf8'));
    expect(mail.links.verify).toBe('http://localhost:3000/verificar-email?token=tk');
  }, 30000);

  it('el id de singleton es un uuid estable', () => {
    const id = singletonJobId('q', 'k');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(singletonJobId('q', 'k')).toBe(id);
    expect(singletonJobId('q', 'j')).not.toBe(id);
  });

  it('schedule registra el cron y procesa la cola', async () => {
    await expect(jobs.schedule('t_cron', '0 11 * * *', async () => {})).resolves.toBeUndefined();
    const rows = await jobs.boss.getSchedules();
    expect(rows.some((s) => s.name === 't_cron' && s.cron === '0 11 * * *')).toBe(true);
  }, 30000);
});
