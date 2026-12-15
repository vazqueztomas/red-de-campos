import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Clock } from '../../clock';
import type { Db } from '../../db/client';
import { jobs as jobsTable } from '../../db/schema';
import type { DailyRunResult, JobHandler, JobOptions, Jobs } from './index';

export const DEFAULT_RETRY_LIMIT = 3;
/** Demora base del backoff exponencial entre reintentos: 10 s, 20 s, 40 s... */
export const DEFAULT_RETRY_DELAY_MS = 10_000;
/** Cuánto queda tomado un job: si el proceso muere a mitad de camino, pasado esto se retoma. */
export const LOCK_MS = 5 * 60_000;
/** Tope del procesamiento diferido tras un `enqueue` (ver `kick`). */
export const DEFAULT_DEFER_BUDGET_MS = 20_000;
/** Los jobs `done` se borran pasada esta antigüedad (en `runDaily`). */
export const DONE_RETENTION_MS = 7 * 86_400_000;
/** Tope de vueltas de `processDue` dentro de `runDaily` (para no quedar en un bucle). */
const DAILY_MAX_ROUNDS = 20;
const DEFAULT_BATCH = 20;

export interface ProcessResult {
  /** Jobs tomados. */
  processed: number;
  done: number;
  /** Fallaron y vuelven a `pending` con backoff. */
  retried: number;
  /** Fallaron y agotaron `max_attempts`. */
  failed: number;
}

export interface DbJobs extends Jobs {
  /** Toma los jobs vencidos (con handler registrado), los corre y deja el resultado en la tabla. */
  processDue(opts?: { limit?: number }): Promise<ProcessResult>;
  /** Espera el procesamiento diferido en curso (tests y cierre del servidor). */
  stop(): Promise<void>;
}

export interface DbJobsOptions {
  db: Db;
  clock: Clock;
  /**
   * Cómo seguir trabajando después de responder: en Vercel, `waitUntil` de `@vercel/functions`;
   * en el servidor Node, disparar y olvidar. Sin `defer`, `enqueue` solo inserta (lo procesa el
   * intervalo o el cron diario).
   */
  defer?: (p: Promise<unknown>) => void;
  /** Demora base del backoff (por defecto 10 s). Se baja en tests. */
  retryDelayMs?: number;
  /** Tope del procesamiento diferido (por defecto 20 s). */
  deferBudgetMs?: number;
  onError?: (e: unknown) => void;
}

type ClaimedRow = {
  id: string;
  name: string;
  data: unknown;
  attempts: number;
  max_attempts: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Cola de trabajos sobre la tabla `jobs` (reemplaza a pg-boss, que en Vercel no puede correr: no
 * hay un proceso que quede escuchando). Se procesa en tres momentos:
 * - justo después de encolar, vía `defer` (el email sale apenas se responde la request);
 * - en el servidor Node, con un intervalo que llama a `processDue`;
 * - una vez por día con `runDaily` (Vercel Cron en el plan Hobby corre como mucho una vez al día),
 *   que además corre los crons registrados y levanta lo que haya quedado pendiente.
 *
 * Los tiempos (`run_at`, `locked_until`) se calculan con el `clock` inyectado y se pasan como
 * parámetro, no con `now()` de SQL, para poder testear con un reloj controlado.
 */
export function createDbJobs(opts: DbJobsOptions): DbJobs {
  const { db, clock } = opts;
  const retryDelayMs = opts.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const deferBudgetMs = opts.deferBudgetMs ?? DEFAULT_DEFER_BUDGET_MS;
  const onError = opts.onError ?? ((e: unknown) => console.error('[jobs]', e));
  const handlers = new Map<string, JobHandler<never>>();
  const crons = new Map<string, { cron: string; handler: JobHandler }>();
  const inFlight = new Set<Promise<unknown>>();
  let draining: Promise<void> | undefined;
  let rerun = false;

  const iso = (ms: number) => new Date(ms).toISOString();

  async function claim(limit: number): Promise<ClaimedRow[]> {
    const names = [...handlers.keys()];
    if (names.length === 0) return [];
    const now = clock.now().getTime();
    const { rows } = await db.execute<ClaimedRow>(sql`
      UPDATE jobs
         SET status = 'running',
             locked_until = ${iso(now + LOCK_MS)}::timestamptz,
             attempts = attempts + 1,
             updated_at = ${iso(now)}::timestamptz
       WHERE id IN (
         SELECT id FROM jobs
          WHERE ((status = 'pending' AND run_at <= ${iso(now)}::timestamptz)
                 OR (status = 'running' AND locked_until < ${iso(now)}::timestamptz))
            AND name IN (${sql.join(
              names.map((n) => sql`${n}`),
              sql`, `,
            )})
          ORDER BY run_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
       )
      RETURNING id, name, data, attempts, max_attempts`);
    return rows;
  }

  async function runOne(job: ClaimedRow): Promise<keyof Omit<ProcessResult, 'processed'>> {
    const handler = handlers.get(job.name);
    try {
      if (!handler) throw new Error(`Sin handler para ${job.name}`);
      await handler(job.data as never);
      const now = clock.now();
      await db
        .update(jobsTable)
        .set({ status: 'done', completedAt: now, lockedUntil: null, updatedAt: now })
        .where(eq(jobsTable.id, job.id));
      return 'done';
    } catch (err) {
      const now = clock.now();
      const lastError = err instanceof Error ? (err.stack ?? err.message) : String(err);
      if (job.attempts < job.max_attempts) {
        const delay = retryDelayMs * 2 ** (job.attempts - 1);
        await db
          .update(jobsTable)
          .set({
            status: 'pending',
            runAt: new Date(now.getTime() + delay),
            lockedUntil: null,
            lastError,
            updatedAt: now,
          })
          .where(eq(jobsTable.id, job.id));
        return 'retried';
      }
      await db
        .update(jobsTable)
        .set({ status: 'failed', lockedUntil: null, lastError, updatedAt: now })
        .where(eq(jobsTable.id, job.id));
      onError(new Error(`Job ${job.name} (${job.id}) falló ${job.attempts} veces: ${lastError}`));
      return 'failed';
    }
  }

  async function processDue(o: { limit?: number } = {}): Promise<ProcessResult> {
    const res: ProcessResult = { processed: 0, done: 0, retried: 0, failed: 0 };
    const claimed = await claim(o.limit ?? DEFAULT_BATCH);
    for (const job of claimed) {
      res.processed++;
      res[await runOne(job)]++;
    }
    return res;
  }

  /** Próximo `run_at` pendiente (de colas con handler), en ms, o undefined. */
  async function nextRunAt(): Promise<number | undefined> {
    const names = [...handlers.keys()];
    if (names.length === 0) return undefined;
    const [row] = await db
      .select({ runAt: sql<string | null>`min(${jobsTable.runAt})` })
      .from(jobsTable)
      .where(and(eq(jobsTable.status, 'pending'), inArray(jobsTable.name, names)));
    return row?.runAt ? new Date(row.runAt).getTime() : undefined;
  }

  /**
   * Procesamiento diferido. Como el cron de Vercel (Hobby) corre una sola vez por día, un email
   * que falla por un error transitorio esperaría hasta el día siguiente. Para evitarlo, dentro del
   * mismo `defer` se reintenta en el proceso: si quedó algo reprogramado, se espera hasta su
   * `run_at` y se vuelve a procesar, siempre dentro del presupuesto de intentos del job y con un
   * tope total de `deferBudgetMs` (20 s: con el backoff de 10 s entra el primer reintento). Lo que
   * no entra lo levanta el intervalo del servidor Node o el cron diario.
   *
   * Si ya hay un drenado en curso en este proceso, no se arranca otro: se marca `rerun` y el que
   * está corriendo da otra vuelta (las vueltas no se pisan entre instancias gracias a
   * `FOR UPDATE SKIP LOCKED`).
   */
  function kick(): Promise<void> {
    if (draining) {
      rerun = true;
      return draining;
    }
    const deadline = Date.now() + deferBudgetMs;
    draining = (async () => {
      try {
        // `waiting`: venimos de esperar un reintento. Si al despertar todavía no está vencido (los
        // timers pueden disparar un poco antes), se vuelve a esperar en vez de abandonar.
        let waiting = false;
        for (;;) {
          rerun = false;
          const r = await processDue();
          if (rerun || r.processed === DEFAULT_BATCH) continue;
          if (r.retried === 0 && !(waiting && r.processed === 0)) return;
          const next = await nextRunAt();
          if (next === undefined) return;
          const wait = Math.max(0, next - clock.now().getTime()) + 5;
          if (Date.now() + wait > deadline) return;
          await sleep(wait);
          waiting = true;
        }
      } catch (err) {
        onError(err);
      } finally {
        draining = undefined;
      }
    })();
    return draining;
  }

  function track(p: Promise<unknown>) {
    inFlight.add(p);
    void p.finally(() => inFlight.delete(p));
  }

  return {
    async enqueue<T>(name: string, data: T, o?: JobOptions) {
      const now = clock.now().getTime();
      const runAt =
        o?.startAfter instanceof Date
          ? o.startAfter
          : new Date(now + (typeof o?.startAfter === 'number' ? o.startAfter * 1000 : 0));
      await db
        .insert(jobsTable)
        .values({
          name,
          data: (data ?? {}) as unknown,
          maxAttempts: 1 + (o?.retryLimit ?? DEFAULT_RETRY_LIMIT),
          runAt,
          singletonKey: o?.singletonKey ?? null,
        })
        .onConflictDoNothing({
          target: [jobsTable.name, jobsTable.singletonKey],
          where: sql`${jobsTable.singletonKey} IS NOT NULL`,
        });
      if (opts.defer) {
        // `kick` nunca rechaza (los errores van a `onError`): no puede romper la request.
        const p = kick();
        track(p);
        try {
          opts.defer(p);
        } catch (err) {
          onError(err);
        }
      }
    },
    async work<T>(name: string, handler: JobHandler<T>) {
      handlers.set(name, handler as JobHandler<never>);
    },
    async schedule(name: string, cron: string, handler: JobHandler) {
      crons.set(name, { cron, handler });
    },
    processDue,
    wake() {
      if (!opts.defer) return;
      const p = kick();
      track(p);
      try {
        opts.defer(p);
      } catch (err) {
        onError(err);
      }
    },
    async runDaily(): Promise<DailyRunResult> {
      const res: DailyRunResult = {
        scheduled: 0,
        scheduledFailed: 0,
        processed: 0,
        done: 0,
        retried: 0,
        failed: 0,
        purged: 0,
      };
      for (const [name, c] of crons) {
        res.scheduled++;
        try {
          await c.handler(undefined);
        } catch (err) {
          res.scheduledFailed++;
          onError(new Error(`Cron ${name} falló: ${String(err)}`));
        }
      }
      // Los reintentos quedan con `run_at` en el futuro, así que no se vuelven a tomar en esta
      // misma corrida: el bucle termina cuando no queda nada vencido.
      for (let i = 0; i < DAILY_MAX_ROUNDS; i++) {
        const r = await processDue({ limit: 50 });
        res.processed += r.processed;
        res.done += r.done;
        res.retried += r.retried;
        res.failed += r.failed;
        if (r.processed === 0) break;
      }
      const purged = await db
        .delete(jobsTable)
        .where(
          and(
            eq(jobsTable.status, 'done'),
            lt(jobsTable.completedAt, new Date(clock.now().getTime() - DONE_RETENTION_MS)),
          ),
        )
        .returning({ id: jobsTable.id });
      res.purged = purged.length;
      return res;
    },
    async stop() {
      while (inFlight.size > 0) await Promise.allSettled([...inFlight]);
    },
  };
}
