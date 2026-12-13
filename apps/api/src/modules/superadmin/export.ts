import { DEMO_EMAIL_DOMAIN } from '@campos/shared/demo';
import type { ExportKind } from '@campos/shared/superadmin';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { superAdminStats } from './stats';

const DEMO_LIKE = `%@${DEMO_EMAIL_DOMAIN}`;
const MAX_ROWS = 50_000;

/** Campo CSV con comillas; neutraliza fórmulas (=, +, -, @) para que Excel no las ejecute. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  // BOM: Excel abre bien las tildes.
  return `﻿${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** Exportaciones del super admin. Nunca incluyen teléfonos, contraseñas ni tokens. */
export async function buildExport(db: Db, kind: ExportKind, now: Date) {
  if (kind === 'usuarios') {
    const r = await db.execute<Record<string, unknown>>(sql`
      SELECT u.id, u.nombre, u.email, u.actividad, u.empresa,
        (u.email_verified_at IS NOT NULL) AS verificado, u.suspended_at, u.created_at,
        (SELECT count(*) FROM campo_members m WHERE m.user_id = u.id AND m.role = 'responsable')::int AS campos_responsable
      FROM users u WHERE u.email NOT LIKE ${DEMO_LIKE} ORDER BY u.created_at LIMIT ${MAX_ROWS}
    `);
    const cols = [
      'id',
      'nombre',
      'email',
      'actividad',
      'empresa',
      'verificado',
      'suspended_at',
      'created_at',
      'campos_responsable',
    ];
    return toCsv(
      cols,
      r.rows.map((row) => cols.map((c) => row[c])),
    );
  }
  if (kind === 'campos') {
    const r = await db.execute<Record<string, unknown>>(sql`
      SELECT c.id, c.name, c.localidad, a1.name AS provincia, c.superficie_ha, c.hidden,
        c.moderated_hidden_at, c.deleted_at, c.created_at,
        (SELECT count(*) FROM lluvias l WHERE l.campo_id = c.id)::int AS lluvias,
        (SELECT count(*) FROM campo_members m WHERE m.campo_id = c.id)::int AS miembros
      FROM campos c JOIN users cu ON cu.id = c.created_by
      LEFT JOIN admin_areas a1 ON a1.id = c.area1_id
      WHERE cu.email NOT LIKE ${DEMO_LIKE} ORDER BY c.created_at LIMIT ${MAX_ROWS}
    `);
    const cols = [
      'id',
      'name',
      'localidad',
      'provincia',
      'superficie_ha',
      'hidden',
      'moderated_hidden_at',
      'deleted_at',
      'created_at',
      'lluvias',
      'miembros',
    ];
    return toCsv(
      cols,
      r.rows.map((row) => cols.map((c) => row[c])),
    );
  }
  if (kind === 'registros') {
    // Serie diaria del último año, todas las métricas del tablero.
    const stats = await superAdminStats(
      db,
      'dia',
      new Date(now.getTime() - 365 * 86_400_000),
      new Date(now.getTime() + 1),
      now,
    );
    const metricas = Object.keys(stats.enRango);
    return toCsv(
      ['dia', ...metricas],
      stats.serie.map((p) => [p.bucket, ...metricas.map((m) => p[m as keyof typeof p])]),
    );
  }
  const r = await db.execute<Record<string, unknown>>(sql`
    SELECT a.created_at, u.email AS actor, a.action, a.target_type, a.target_id, a.ip, a.details
    FROM admin_audit a LEFT JOIN users u ON u.id = a.actor_id
    ORDER BY a.created_at DESC LIMIT ${MAX_ROWS}
  `);
  const cols = ['created_at', 'actor', 'action', 'target_type', 'target_id', 'ip', 'details'];
  return toCsv(
    cols,
    r.rows.map((row) => cols.map((c) => (c === 'details' ? JSON.stringify(row[c]) : row[c]))),
  );
}
