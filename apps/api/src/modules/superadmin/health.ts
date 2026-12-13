import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { cronRuns } from '../../db/schema';
import { demoEnabled } from '../demo/routes';

const STALE_CRON_MS = 26 * 3600_000;

async function timed<T>(fn: () => Promise<T>, timeoutMs = 3000) {
  const t0 = performance.now();
  try {
    const value = await Promise.race([
      fn(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
    ]);
    return { ok: true as const, ms: Math.round(performance.now() - t0), value };
  } catch (err) {
    return {
      ok: false as const,
      ms: Math.round(performance.now() - t0),
      error: err instanceof Error && err.message === 'timeout' ? 'Sin respuesta (3 s)' : 'Falló',
    };
  }
}

/** Estado del sistema para /admin/sistema. Sin secretos: solo drivers, tiempos y conteos. */
export async function systemHealth(app: FastifyInstance) {
  const now = app.clock.now();
  const env = process.env;
  const db = await timed(async () => {
    const r = await app.db.execute<{ pg: string; postgis: string | null }>(
      sql`SELECT current_setting('server_version') AS pg,
        (SELECT extversion FROM pg_extension WHERE extname = 'postgis') AS postgis`,
    );
    return r.rows[0];
  });
  const storage = await timed(() =>
    app.storage.getSignedUrl('health/check.txt', { method: 'GET', expiresInSec: 60 }),
  );
  const [cron] = await app.db.select().from(cronRuns).where(sql`${cronRuns.name} = 'daily'`);
  const jobs = await app.db.execute<{ status: string; n: number; oldest: string | null }>(sql`
    SELECT status, count(*)::int AS n, min(run_at) AS oldest FROM jobs GROUP BY status
  `);
  const failedNames = await app.db.execute<{ name: string; n: number }>(sql`
    SELECT name, count(*)::int AS n FROM jobs WHERE status = 'failed' GROUP BY name ORDER BY n DESC
  `);
  const errores = await app.db.execute<{ dia: number; semana: number }>(sql`
    SELECT count(*) FILTER (WHERE created_at > ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz)::int AS dia,
      count(*) FILTER (WHERE created_at > ${new Date(now.getTime() - 7 * 86_400_000).toISOString()}::timestamptz)::int AS semana
    FROM app_errors
  `);
  const ultimosErrores = await app.db.execute<{
    route: string;
    method: string;
    message: string | null;
    createdAt: string;
  }>(sql`
    SELECT route, method, message, created_at AS "createdAt" FROM app_errors
    ORDER BY created_at DESC LIMIT 10
  `);
  const byStatus = Object.fromEntries(jobs.rows.map((r) => [r.status, Number(r.n)]));
  const lastRunAt = cron?.lastRunAt ?? null;
  return {
    generadoEn: now.toISOString(),
    api: {
      ok: true,
      entorno: env.VERCEL_ENV ?? app.config.NODE_ENV,
      region: env.VERCEL_REGION ?? null,
      uptimeSeg: Math.round(process.uptime()),
      node: process.version,
    },
    db: db.ok
      ? { ok: true, ms: db.ms, postgres: db.value?.pg ?? null, postgis: db.value?.postgis ?? null }
      : { ok: false, ms: db.ms, error: db.error },
    storage: {
      driver: app.config.STORAGE_DRIVER,
      ok: storage.ok,
      ms: storage.ms,
      ...(storage.ok ? {} : { error: storage.error }),
    },
    email: { driver: app.config.MAIL_DRIVER, enabled: app.config.MAIL_DRIVER !== 'off' },
    cron: {
      nombre: 'daily (aviso de vencimientos y reintentos de la cola)',
      ultimaCorrida: lastRunAt?.toISOString() ?? null,
      ok: cron?.ok ?? null,
      atrasado: !lastRunAt || now.getTime() - lastRunAt.getTime() > STALE_CRON_MS,
      resultado: cron?.result ?? null,
      // Fuera de Vercel (dev, stack local) el diario lo dispara server.ts sin secreto.
      secretConfigurado: !!app.config.CRON_SECRET || !env.VERCEL,
    },
    cola: {
      pendientes: byStatus.pending ?? 0,
      corriendo: byStatus.running ?? 0,
      fallidos: byStatus.failed ?? 0,
      hechos: byStatus.done ?? 0,
      pendienteMasViejo: jobs.rows.find((r) => r.status === 'pending')?.oldest ?? null,
      fallidosPorTipo: failedNames.rows,
    },
    errores: {
      ultimas24h: Number(errores.rows[0]?.dia ?? 0),
      ultimos7d: Number(errores.rows[0]?.semana ?? 0),
      recientes: ultimosErrores.rows,
    },
    deploy: {
      commit: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
      rama: env.VERCEL_GIT_COMMIT_REF ?? null,
      mensaje: env.VERCEL_GIT_COMMIT_MESSAGE?.split('\n')[0]?.slice(0, 140) ?? null,
      autor: env.VERCEL_GIT_COMMIT_AUTHOR_LOGIN ?? null,
      url: env.VERCEL_URL ?? null,
      deploymentId: env.VERCEL_DEPLOYMENT_ID ?? null,
    },
    modos: {
      demo: demoEnabled(app.config),
      emailsHabilitados: app.config.MAIL_DRIVER !== 'off',
    },
  };
}
