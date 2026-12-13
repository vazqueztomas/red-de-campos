import type { Db } from '../../db/client';
import { cronRuns } from '../../db/schema';

/** Guarda la última corrida de un trabajo programado (lo muestra /admin/sistema). Nunca tira. */
export async function recordCronRun(
  db: Db,
  name: string,
  ok: boolean,
  result: Record<string, unknown>,
  now: Date,
) {
  try {
    await db
      .insert(cronRuns)
      .values({ name, lastRunAt: now, ok, result })
      .onConflictDoUpdate({ target: cronRuns.name, set: { lastRunAt: now, ok, result } });
  } catch {
    // La métrica no puede romper el cron.
  }
}
