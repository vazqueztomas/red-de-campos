import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { campoMembers, campos } from '../../db/schema';
import { hoyAr } from '../clima/series';
import { notify } from '../notifications/notify';
import { lunesDe, resumenDeSemana, ultimaSemanaCompleta } from './service';

export const RESUMEN_DAILY = 'resumen_semanal_avisos';
/** Informativo: el disparo real es `jobs.runDaily()` (una vez por día en el plan Hobby). */
export const RESUMEN_CRON = '0 11 * * *';

/**
 * Los lunes avisa al responsable de cada campo que ya está el resumen de la semana que terminó,
 * si hubo lluvias o novedades. El PDF no se guarda: se arma al abrirlo (sin migraciones, sin
 * almacenamiento). Un aviso por campo, responsable y semana (`dedupeKey`), así que si el cron
 * diario se repite o se atrasa un día, no duplica: el martes todavía manda el de la semana si
 * el lunes no corrió.
 */
export async function runResumenSemanalAvisos(app: FastifyInstance): Promise<{ notified: number }> {
  const now = app.clock.now();
  const hoy = hoyAr(now);
  // Lunes o martes (tolera un cron que no corrió el lunes). Otros días no hace nada.
  const dow = new Date(`${hoy}T00:00:00Z`).getUTCDay();
  if (dow !== 1 && dow !== 2) return { notified: 0 };
  const semana = ultimaSemanaCompleta(now);
  if (lunesDe(hoy) === semana.desde) return { notified: 0 };

  const miembros = await app.db
    .select({ userId: campoMembers.userId, campoId: campoMembers.campoId, nombre: campos.name })
    .from(campoMembers)
    .innerJoin(campos, eq(campos.id, campoMembers.campoId))
    .where(
      and(
        eq(campoMembers.role, 'responsable'),
        isNull(campos.deletedAt),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );

  let notified = 0;
  for (const m of miembros) {
    const r = await resumenDeSemana(app.db, m.campoId, semana);
    if (r.mm === 0 && r.novedades === 0) continue;
    const inserted = await notify(
      app.db,
      m.userId,
      'resumen_semanal',
      {
        campoId: m.campoId,
        campoName: m.nombre,
        semana: semana.desde,
        hasta: semana.hasta,
        mm: r.mm,
        novedades: r.novedades,
        resumen: `${r.mm} mm de lluvia y ${r.novedades} ${r.novedades === 1 ? 'novedad' : 'novedades'}`,
      },
      `resumen:${m.campoId}:${semana.desde}:${m.userId}`,
    );
    if (inserted) notified++;
  }
  return { notified };
}
