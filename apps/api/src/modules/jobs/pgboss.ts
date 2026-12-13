import { createHash } from 'node:crypto';
import { PgBoss } from 'pg-boss';
import type { JobHandler, JobOptions, Jobs } from './index';

export const DEFAULT_RETRY_LIMIT = 3;
/** Demora base (segundos) del backoff exponencial entre reintentos. */
export const DEFAULT_RETRY_DELAY_S = 10;

export interface PgBossJobs extends Jobs {
  boss: PgBoss;
  start(): Promise<void>;
  /** Para de tomar trabajos, espera a los activos y cierra el pool. */
  stop(): Promise<void>;
}

export interface PgBossJobsOptions {
  connectionString: string;
  /** Esquema de pg-boss (por defecto `pgboss`). */
  schema?: string;
  onError?: (err: Error) => void;
  /** Demora base del backoff (por defecto 10 s). Se baja en tests. */
  retryDelaySeconds?: number;
  /** Cada cuánto consulta la cola un worker (por defecto 2 s en pg-boss). */
  pollingIntervalSeconds?: number;
}

/** UUID determinístico para (cola, singletonKey): un id repetido no se vuelve a insertar. */
export function singletonJobId(name: string, key: string): string {
  const h = createHash('sha256').update(`${name}\0${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Implementación real de `Jobs` sobre pg-boss (mismo Postgres, esquema propio). Reintentos: 3 con
 * backoff exponencial. `singletonKey` evita encolar dos veces el mismo trabajo lógico: se usa un
 * id determinístico, así que vale mientras pg-boss retenga el job (7 días tras completarse).
 */
export function createPgBossJobs(opts: PgBossJobsOptions): PgBossJobs {
  const boss = new PgBoss({
    connectionString: opts.connectionString,
    schema: opts.schema ?? 'pgboss',
  });
  boss.on('error', (err) => (opts.onError ?? ((e) => console.error('[pg-boss]', e)))(err));

  const retryDelay = opts.retryDelaySeconds ?? DEFAULT_RETRY_DELAY_S;
  const workOpts = opts.pollingIntervalSeconds
    ? { pollingIntervalSeconds: opts.pollingIntervalSeconds }
    : {};
  const queues = new Map<string, Promise<void>>();
  const ensureQueue = (name: string) => {
    let p = queues.get(name);
    if (!p) {
      p = boss.createQueue(name, {
        retryLimit: DEFAULT_RETRY_LIMIT,
        retryDelay,
        retryBackoff: true,
      });
      queues.set(name, p);
      p.catch(() => queues.delete(name));
    }
    return p;
  };

  return {
    boss,
    async start() {
      await boss.start();
    },
    async stop() {
      await boss.stop({ graceful: true });
    },
    async enqueue<T>(name: string, data: T, o?: JobOptions) {
      await ensureQueue(name);
      await boss.send(name, data as object, {
        retryLimit: o?.retryLimit ?? DEFAULT_RETRY_LIMIT,
        retryBackoff: o?.retryBackoff ?? true,
        retryDelay,
        ...(o?.startAfter !== undefined ? { startAfter: o.startAfter } : {}),
        ...(o?.singletonKey
          ? { singletonKey: o.singletonKey, id: singletonJobId(name, o.singletonKey) }
          : {}),
      });
    },
    async work<T>(name: string, handler: JobHandler<T>) {
      await ensureQueue(name);
      await boss.work<T>(name, workOpts, async (jobs) => {
        for (const job of jobs) await handler(job.data);
      });
    },
    async schedule(name: string, cron: string, handler: JobHandler) {
      await ensureQueue(name);
      await boss.schedule(name, cron, null, { tz: 'UTC' });
      await boss.work(name, workOpts, async () => {
        await handler(undefined);
      });
    },
  };
}
