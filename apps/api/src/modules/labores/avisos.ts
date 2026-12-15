import type { LABOR_TIPOS } from '@campos/shared/labores';
import { and, gt, inArray, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { campoMembers, campos } from '../../db/schema';
import { hoyAr } from '../clima/series';
import { notify } from '../notifications/notify';
import { laboresPlanificadasPara } from './service';

export const LABORES_DAILY = 'labores_avisos';
/** Informativo: el disparo real es `jobs.runDaily()`. */
export const LABORES_CRON = '0 11 * * *';

const ROTULO: Record<(typeof LABOR_TIPOS)[number], string> = {
  siembra: 'Siembra',
  aplicacion: 'Aplicación',
  fertilizacion: 'Fertilización',
  labranza: 'Labranza',
  cosecha: 'Cosecha',
  otro: 'Labor',
};

/**
 * Avisa a quien carga datos (responsable y editores con acceso vigente) de las labores planificadas
 * para mañana, una notificación por campo y día. Solo nombres de campo y lote.
 */
export async function runLaboresAvisos(app: FastifyInstance): Promise<{ notified: number }> {
  const now = app.clock.now();
  const hoy = hoyAr(now);
  const manana = new Date(`${hoy}T00:00:00Z`);
  manana.setUTCDate(manana.getUTCDate() + 1);
  const fecha = manana.toISOString().slice(0, 10);

  const rows = await laboresPlanificadasPara(app.db, fecha);
  if (rows.length === 0) return { notified: 0 };
  const porCampo = new Map<string, typeof rows>();
  for (const r of rows) porCampo.set(r.campoId, [...(porCampo.get(r.campoId) ?? []), r]);

  const campoIds = [...porCampo.keys()];
  const nombres = new Map(
    (
      await app.db
        .select({ id: campos.id, name: campos.name })
        .from(campos)
        .where(and(inArray(campos.id, campoIds), isNull(campos.deletedAt)))
    ).map((c) => [c.id, c.name]),
  );
  const miembros = await app.db
    .select({ userId: campoMembers.userId, campoId: campoMembers.campoId })
    .from(campoMembers)
    .where(
      and(
        inArray(campoMembers.campoId, campoIds),
        inArray(campoMembers.role, ['responsable', 'editor']),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );

  let notified = 0;
  for (const m of miembros) {
    const lista = porCampo.get(m.campoId);
    const campoName = nombres.get(m.campoId);
    if (!lista || !campoName) continue;
    const resumen = `${lista
      .slice(0, 3)
      .map((l) => `${ROTULO[l.tipo as keyof typeof ROTULO] ?? 'Labor'} en ${l.loteNombre}`)
      .join(', ')}${lista.length > 3 ? ` y ${lista.length - 3} más` : ''}`;
    const inserted = await notify(
      app.db,
      m.userId,
      'labor_manana',
      { campoId: m.campoId, campoName, fecha, resumen, cantidad: lista.length },
      `labor:${m.campoId}:${fecha}:${m.userId}`,
    );
    if (inserted) notified++;
  }
  return { notified };
}
