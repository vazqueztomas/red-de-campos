import { DEMO_EMAIL_DOMAIN } from '@campos/shared/demo';
import type { StatsMetrica, StatsPeriodo, StatsResponse } from '@campos/shared/superadmin';
import { STATS_METRICAS } from '@campos/shared/superadmin';
import { type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { AppError } from '../../http/errors';

/** Los cortes por día/semana/mes se hacen en hora argentina. */
export const STATS_TZ = 'America/Argentina/Buenos_Aires';
const DEMO_LIKE = `%@${DEMO_EMAIL_DOMAIN}`;
const UNIT: Record<StatsPeriodo, string> = { dia: 'day', semana: 'week', mes: 'month' };
const MAX_BUCKETS: Record<StatsPeriodo, number> = { dia: 400, semana: 260, mes: 120 };
const DAY_MS = 86_400_000;
const DEFAULT_SPAN_MS: Record<StatsPeriodo, number> = {
  dia: 30 * DAY_MS,
  semana: 12 * 7 * DAY_MS,
  mes: 365 * DAY_MS,
};

export function defaultRange(periodo: StatsPeriodo, now: Date, desde?: Date, hasta?: Date) {
  const h = hasta ?? new Date(now.getTime() + 1);
  const d = desde ?? new Date(h.getTime() - DEFAULT_SPAN_MS[periodo]);
  if (d >= h) throw new AppError('invalid_range', 400, '"desde" tiene que ser anterior a "hasta"');
  const buckets = (h.getTime() - d.getTime()) / ({ dia: 1, semana: 7, mes: 28 }[periodo] * DAY_MS);
  if (buckets > MAX_BUCKETS[periodo]) {
    throw new AppError('invalid_range', 400, 'Rango demasiado largo para ese período');
  }
  return { desde: d, hasta: h };
}

// Fuente de cada métrica: `ts` es el instante que la ubica en el tiempo; `from` es el resto de la
// consulta (con su WHERE base). `distinct` cuenta valores distintos en vez de filas.
interface Source {
  ts: SQL;
  from: SQL;
  distinct?: SQL;
}

const notDemoUser = (col: SQL) =>
  sql`NOT EXISTS (SELECT 1 FROM users du WHERE du.id = ${col} AND du.email LIKE ${DEMO_LIKE})`;
const notDemoCampo = (col: SQL) =>
  sql`NOT EXISTS (SELECT 1 FROM campos dc JOIN users dcu ON dcu.id = dc.created_by
      WHERE dc.id = ${col} AND dcu.email LIKE ${DEMO_LIKE})`;

const SOURCES: Record<StatsMetrica, Source> = {
  registros: { ts: sql`u.created_at`, from: sql`users u WHERE u.email NOT LIKE ${DEMO_LIKE}` },
  // Activo = abrió sesión o generó algún evento de uso (vio una ficha, buscó, cargó algo).
  activos: {
    ts: sql`a.at`,
    distinct: sql`a.user_id`,
    from: sql`(
      SELECT user_id, created_at AS at FROM usage_events WHERE user_id IS NOT NULL
      UNION ALL
      SELECT user_id, created_at AS at FROM sessions WHERE impersonated_by IS NULL
    ) a WHERE ${notDemoUser(sql`a.user_id`)}`,
  },
  campos: { ts: sql`c.created_at`, from: sql`campos c WHERE ${notDemoUser(sql`c.created_by`)}` },
  lluvias: { ts: sql`l.created_at`, from: sql`lluvias l WHERE ${notDemoCampo(sql`l.campo_id`)}` },
  solicitudes: {
    ts: sql`r.created_at`,
    from: sql`access_requests r WHERE ${notDemoCampo(sql`r.campo_id`)}`,
  },
  aprobadas: {
    ts: sql`r.decided_at`,
    from: sql`access_requests r WHERE r.status = 'approved' AND r.decided_at IS NOT NULL
      AND ${notDemoCampo(sql`r.campo_id`)}`,
  },
  invitaciones: {
    ts: sql`i.created_at`,
    from: sql`invitations i WHERE ${notDemoCampo(sql`i.campo_id`)}`,
  },
  invitacionesAceptadas: {
    ts: sql`i.accepted_at`,
    from: sql`invitations i WHERE i.accepted_at IS NOT NULL AND ${notDemoCampo(sql`i.campo_id`)}`,
  },
  archivos: {
    ts: sql`e.created_at`,
    from: sql`usage_events e WHERE e.type = 'archivo_subido'`,
  },
  errores: { ts: sql`x.created_at`, from: sql`app_errors x WHERE true` },
};

const fmtBucket = (v: unknown) =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

async function seriesOf(db: Db, src: Source, unit: string, desde: Date, hasta: Date) {
  const agg = src.distinct ? sql`count(DISTINCT ${src.distinct})` : sql`count(*)`;
  const res = await db.execute<{ bucket: string; n: number; total: number }>(sql`
    SELECT to_char(date_trunc(${unit}, ${src.ts} AT TIME ZONE ${STATS_TZ}), 'YYYY-MM-DD') AS bucket,
      ${agg}::int AS n
    FROM ${src.from} AND ${src.ts} >= ${desde.toISOString()}::timestamptz
      AND ${src.ts} < ${hasta.toISOString()}::timestamptz
    GROUP BY 1
  `);
  const [tot] = (
    await db.execute<{ total: number }>(sql`
    SELECT ${agg}::int AS total FROM ${src.from}
      AND ${src.ts} >= ${desde.toISOString()}::timestamptz AND ${src.ts} < ${hasta.toISOString()}::timestamptz
  `)
  ).rows;
  return { rows: res.rows, total: Number(tot?.total ?? 0) };
}

async function buckets(db: Db, unit: string, desde: Date, hasta: Date): Promise<string[]> {
  const res = await db.execute<{ b: string }>(sql`
    SELECT to_char(g, 'YYYY-MM-DD') AS b FROM generate_series(
      date_trunc(${unit}, ${desde.toISOString()}::timestamptz AT TIME ZONE ${STATS_TZ}),
      date_trunc(${unit}, (${hasta.toISOString()}::timestamptz - interval '1 millisecond') AT TIME ZONE ${STATS_TZ}),
      ('1 ' || ${unit})::interval
    ) g
  `);
  return res.rows.map((r) => fmtBucket(r.b));
}

async function totales(db: Db, now: Date): Promise<StatsResponse['totales']> {
  const nowIso = now.toISOString();
  const res = await db.execute<StatsResponse['totales']>(sql`
    SELECT
      (SELECT count(*) FROM users WHERE email NOT LIKE ${DEMO_LIKE})::int AS "usuarios",
      (SELECT count(*) FROM users WHERE email NOT LIKE ${DEMO_LIKE} AND suspended_at IS NOT NULL)::int AS "usuariosSuspendidos",
      (SELECT count(*) FROM campos c WHERE c.deleted_at IS NULL AND ${notDemoUser(sql`c.created_by`)})::int AS "campos",
      (SELECT count(*) FROM campos c WHERE c.deleted_at IS NULL AND c.hidden AND ${notDemoUser(sql`c.created_by`)})::int AS "camposOcultos",
      (SELECT count(*) FROM lluvias l WHERE ${notDemoCampo(sql`l.campo_id`)})::int AS "lluvias",
      (SELECT count(*) FROM campo_members m WHERE m.role <> 'responsable'
        AND (m.expires_at IS NULL OR m.expires_at > ${nowIso}::timestamptz)
        AND ${notDemoCampo(sql`m.campo_id`)})::int AS "accesosVigentes",
      (SELECT count(*) FROM access_requests r WHERE r.status = 'pending' AND ${notDemoCampo(sql`r.campo_id`)})::int AS "solicitudesPendientes",
      (SELECT count(*) FROM reportes WHERE status = 'abierto')::int AS "reportesAbiertos"
  `);
  return res.rows[0]!;
}

/** Embudo de las cuentas registradas en el rango: visita → registro → primer campo → primera lluvia. */
async function embudo(db: Db, desde: Date, hasta: Date): Promise<StatsResponse['embudo']> {
  const d = desde.toISOString();
  const h = hasta.toISOString();
  const res = await db.execute<StatsResponse['embudo']>(sql`
    WITH nuevos AS (
      SELECT id FROM users WHERE email NOT LIKE ${DEMO_LIKE}
        AND created_at >= ${d}::timestamptz AND created_at < ${h}::timestamptz
    )
    SELECT
      (SELECT count(*) FROM usage_events WHERE type = 'visita'
        AND created_at >= ${d}::timestamptz AND created_at < ${h}::timestamptz)::int AS "visitas",
      (SELECT count(*) FROM nuevos)::int AS "registros",
      (SELECT count(*) FROM nuevos n WHERE EXISTS (SELECT 1 FROM campos c WHERE c.created_by = n.id))::int AS "conCampo",
      (SELECT count(*) FROM nuevos n WHERE EXISTS (SELECT 1 FROM lluvias l WHERE l.created_by = n.id))::int AS "conLluvia"
  `);
  return res.rows[0]!;
}

export async function superAdminStats(
  db: Db,
  periodo: StatsPeriodo,
  desde: Date,
  hasta: Date,
  now: Date,
): Promise<StatsResponse> {
  const unit = UNIT[periodo];
  const keys = await buckets(db, unit, desde, hasta);
  const serie = keys.map((bucket) => {
    const p = { bucket } as StatsResponse['serie'][number];
    for (const m of STATS_METRICAS) p[m] = 0;
    return p;
  });
  const byKey = new Map(serie.map((p) => [p.bucket, p]));
  const enRango = {} as Record<StatsMetrica, number>;
  for (const m of STATS_METRICAS) {
    const { rows, total } = await seriesOf(db, SOURCES[m], unit, desde, hasta);
    for (const r of rows) {
      const p = byKey.get(fmtBucket(r.bucket));
      if (p) p[m] = Number(r.n);
    }
    enRango[m] = total;
  }
  return {
    periodo,
    desde: desde.toISOString(),
    hasta: hasta.toISOString(),
    serie,
    enRango,
    totales: await totales(db, now),
    embudo: await embudo(db, desde, hasta),
  };
}
