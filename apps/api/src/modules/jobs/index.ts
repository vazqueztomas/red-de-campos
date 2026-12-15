export interface JobOptions {
  retryLimit?: number;
  retryBackoff?: boolean;
  /** Demora el job (Date absoluta o segundos). */
  startAfter?: Date | number;
  /** Evita encolar dos veces el mismo trabajo lógico. */
  singletonKey?: string;
}

export type JobHandler<T = unknown> = (data: T) => Promise<void>;

/** Resultado de `runDaily()`: cuántos crons corrieron y qué pasó con la cola. */
export interface DailyRunResult {
  /** Crons registrados que se ejecutaron. */
  scheduled: number;
  /** Crons cuyo handler tiró. */
  scheduledFailed: number;
  /** Jobs tomados de la cola. */
  processed: number;
  done: number;
  /** Fallaron y quedaron para otro intento. */
  retried: number;
  /** Fallaron y agotaron los intentos. */
  failed: number;
  /** Jobs terminados viejos que se borraron. */
  purged: number;
}

/**
 * Cola de trabajos. Implementación real sobre la tabla `jobs` (`./db`, `createDbJobs`); acá, la
 * interfaz y un fake.
 */
export interface Jobs {
  enqueue<T = unknown>(name: string, data: T, opts?: JobOptions): Promise<void>;
  /** Registra el procesador de una cola. */
  work<T = unknown>(name: string, handler: JobHandler<T>): Promise<void>;
  /** Cron de 5 campos, en UTC. */
  schedule(name: string, cron: string, handler: JobHandler): Promise<void>;
  /**
   * Trabajo diario (lo dispara `GET /v1/cron/daily`): corre todos los crons registrados y procesa
   * lo que haya pendiente en la cola. El campo `cron` de `schedule` es informativo: el disparo es
   * uno por día.
   */
  runDaily(): Promise<DailyRunResult>;
  /**
   * Procesa lo vencido después de responder (sin esperar). Para trabajos que se insertan en la
   * tabla `jobs` dentro de una transacción ajena (p. ej. el push de `notify()`) y por eso no
   * pasaron por `enqueue`. Opcional: el fake de tests no lo implementa.
   */
  wake?(): void;
}

export interface EnqueuedJob<T = unknown> {
  name: string;
  data: T;
  opts?: JobOptions;
}

/** Jobs en memoria: guarda lo encolado para que los tests lo inspeccionen. */
export interface FakeJobs extends Jobs {
  /** Jobs encolados (todos, o solo los de `name`). */
  enqueued<T = unknown>(name?: string): EnqueuedJob<T>[];
  /** Crons registrados. */
  scheduled(): Array<{ name: string; cron: string }>;
  /** Procesa (con los handlers de `work`) lo encolado que todavía no corrió. Devuelve cuántos corrió. */
  runPending(name?: string): Promise<number>;
  /** Ejecuta el handler de un cron registrado (para simular el disparo diario). */
  runScheduled(name: string): Promise<void>;
  clear(): void;
}

export function createFakeJobs(): FakeJobs {
  const queue: Array<EnqueuedJob & { done: boolean }> = [];
  const handlers = new Map<string, JobHandler<never>>();
  const crons = new Map<string, { cron: string; handler: JobHandler }>();

  async function runPending(name?: string): Promise<number> {
    let n = 0;
    for (const job of queue) {
      if (job.done || (name && job.name !== name)) continue;
      const h = handlers.get(job.name);
      if (!h) continue;
      job.done = true;
      await h(job.data as never);
      n++;
    }
    return n;
  }

  return {
    async enqueue(name, data, opts) {
      if (
        opts?.singletonKey &&
        queue.some((j) => j.name === name && j.opts?.singletonKey === opts.singletonKey)
      ) {
        return;
      }
      queue.push({ name, data, opts, done: false });
    },
    async work(name, handler) {
      handlers.set(name, handler as JobHandler<never>);
    },
    async schedule(name, cron, handler) {
      crons.set(name, { cron, handler });
    },
    enqueued<T = unknown>(name?: string) {
      return queue
        .filter((j) => !name || j.name === name)
        .map(({ done: _d, ...j }) => j) as EnqueuedJob<T>[];
    },
    scheduled: () => [...crons].map(([name, { cron }]) => ({ name, cron })),
    runPending,
    async runScheduled(name) {
      const c = crons.get(name);
      if (!c) throw new Error(`Cron no registrado: ${name}`);
      await c.handler(undefined);
    },
    async runDaily() {
      let scheduledFailed = 0;
      for (const [, c] of crons) {
        try {
          await c.handler(undefined);
        } catch {
          scheduledFailed++;
        }
      }
      const processed = await runPending();
      return {
        scheduled: crons.size,
        scheduledFailed,
        processed,
        done: processed,
        retried: 0,
        failed: 0,
        purged: 0,
      };
    },
    clear() {
      queue.length = 0;
    },
  };
}
