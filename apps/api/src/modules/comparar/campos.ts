import { campanaDe } from '@campos/shared/campana';
import type { CompararCampoItem, CompararCamposResponse } from '@campos/shared/comparar';
import { and, asc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { campoMembers, campos, lotes } from '../../db/schema';
import { AppError } from '../../http/errors';
import { MATRIX } from '../access/authorize';
import { selectCampos } from '../campos/queries';
import { hoyAr } from '../clima/series';
import { type ClimaContext, getDias } from '../clima/service';
import { getCampaignStartMonth } from '../lluvias/acumulados';
import { getActividad } from './actividad';
import { calcCampana, type DiasMap, rangoCampana } from './calc';

export interface CamposOpts {
  userId: string;
  ids: string[];
  campana?: string;
  now: Date;
  ctxBase: Omit<ClimaContext, 'campoId' | 'locationPublic' | 'incluyePluviometros'>;
}

/** Campos a los que tengo acceso vigente (cualquier rol lee los datos completos). */
async function misCampos(db: DbOrTx, userId: string, now: Date) {
  const ms = await db
    .select({ campoId: campoMembers.campoId, role: campoMembers.role })
    .from(campoMembers)
    .where(
      and(
        eq(campoMembers.userId, userId),
        or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
      ),
    );
  const ids = ms.map((m) => m.campoId);
  if (ids.length === 0) return [];
  const rows = await selectCampos(db)
    .where(and(isNull(campos.deletedAt), inArray(campos.id, ids)))
    .orderBy(asc(campos.name), asc(campos.id));
  return rows.map((r) => ({ row: r, role: ms.find((m) => m.campoId === r.id)!.role }));
}

/** Varios campos míos lado a lado en una campaña: lluvia, superficie, cultivos y actividad. */
export async function getComparacionCampos(
  db: DbOrTx,
  o: CamposOpts,
): Promise<CompararCamposResponse> {
  const mios = await misCampos(db, o.userId, o.now);
  const disponibles = mios
    .filter((m) => MATRIX[m.role].includes('campo.read_full'))
    .map((m) => ({ campoId: m.row.id, nombre: m.row.name }));

  const elegidos = o.ids.length
    ? o.ids.map((id) => {
        const m = mios.find((x) => x.row.id === id);
        if (!m) throw new AppError('forbidden', 403, 'No tenés acceso a ese campo');
        return m;
      })
    : mios.slice(0, 2);

  const hoy = hoyAr(o.now);
  const primerStart = elegidos[0] ? await getCampaignStartMonth(db, elegidos[0].row.id) : 7;
  const campana = o.campana ?? campanaDe(hoy, primerStart);

  const items: CompararCampoItem[] = [];
  let estado: 'ok' | 'cargando' = 'ok';
  for (const { row, role } of elegidos) {
    const startMonth = await getCampaignStartMonth(db, row.id);
    const { desde, hasta } = rangoCampana(campana, startMonth);
    const [lng, lat] = row.locationPublic.coordinates;
    const ctx: ClimaContext = {
      ...o.ctxBase,
      campoId: row.id,
      locationPublic: { lat, lng },
      incluyePluviometros: true,
    };
    const d = desde > hoy ? hoy : desde;
    const dias = await getDias(ctx, d, hasta < hoy ? hasta : hoy);
    if (dias.estado === 'cargando') estado = 'cargando';
    const map: DiasMap = new Map(dias.dias.map((x) => [x.fecha, x]));
    const [actividad] = await getActividad(db, {
      campoId: row.id,
      campanas: [campana],
      startMonth,
      userId: o.userId,
      veTodasLasVisitas: MATRIX[role].includes('visita.read_all'),
    });
    const ls = await db
      .select({ ha: lotes.superficieHa })
      .from(lotes)
      .where(eq(lotes.campoId, row.id));
    const conHa = ls.filter((l) => l.ha != null);
    items.push({
      campoId: row.id,
      nombre: row.name,
      zona: [row.area2Name, row.area1Name].filter(Boolean).join(', ') || null,
      cantLotes: ls.length,
      haTotales: conHa.length
        ? Math.round(conHa.reduce((a, l) => a + (l.ha as number), 0) * 10) / 10
        : null,
      lluvia: calcCampana(campana, map, startMonth, hoy),
      actividad,
    });
  }
  return { campana, disponibles, campos: items, estado };
}
