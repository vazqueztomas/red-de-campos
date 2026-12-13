export interface JobOptions {
  retryLimit?: number;
  retryBackoff?: boolean;
  /** Demora el job (Date absoluta o segundos). */
  startAfter?: Date | number;
  /** Evita encolar dos veces el mismo trabajo lógico. */
  singletonKey?: string;
}

export type JobHandler<T = unknown> = (data: T) => Promise<void>;

/** Cola de trabajos. Implementación real (pg-boss) en la tarea 6.1; acá, la interfaz y un fake. */
export interface Jobs {
  enqueue<T = unknown>(name: string, data: T, opts?: JobOptions): Promise<void>;
  /** Registra el procesador de una cola. */
  work<T = unknown>(name: string, handler: JobHandler<T>): Promise<void>;
  /** Cron de 5 campos, en UTC. */
  schedule(name: string, cron: string, handler: JobHandler): Promise<void>;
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
    async runPending(name) {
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
    },
    async runScheduled(name) {
      const c = crons.get(name);
      if (!c) throw new Error(`Cron no registrado: ${name}`);
      await c.handler(undefined);
    },
    clear() {
      queue.length = 0;
    },
  };
}
