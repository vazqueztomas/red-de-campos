import { campanaDe } from '@campos/shared/campana';
import type { CampoDatosPublicos, PublicoLluviasCampana } from '@campos/shared/campos';
import { UuidSchema } from '@campos/shared/ids';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { cultivosCampana, lotes } from '../../db/schema';
import { AppError } from '../../http/errors';
import { getActiveRole } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getCampoRow } from '../campos/queries';
import { assertSameSandbox } from '../demo/scope';
import {
  type AcumuladosCampana,
  getAcumuladosCampanaPorPluviometro,
  getCampaignStartMonth,
} from '../lluvias/acumulados';
import { getUltimasLluvias } from '../lluvias/service';

const IdParams = z.object({ id: UuidSchema });
export const PUBLICO_ULTIMAS_LLUVIAS = 10;

/**
 * Una sola serie "del campo", sin nombre de pluviómetro: la de lluvias sin pluviómetro si tiene
 * datos; si no, la primera serie con datos (el pluviómetro que más tarde se cargó no importa);
 * si ninguna tiene, la primera.
 */
function principal(series: AcumuladosCampana[]): AcumuladosCampana {
  const conDatos = series.filter((s) => s.total.mmTotal > 0);
  return conDatos.find((s) => s.pluviometroId === null) ?? conDatos[0] ?? series[0]!;
}

function publica(s: AcumuladosCampana): PublicoLluviasCampana {
  return { campana: s.campana, total: s.total, meses: s.meses };
}

function anteriorDe(now: Date, startMonth: number): string {
  return campanaDe(new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1)), startMonth);
}

const routes: FastifyPluginAsync = async (app) => {
  // GET /v1/campos/:id/publico: lo que el responsable eligió mostrar sin pedir acceso
  // (`campos.datos_publicos`). Con `nada` responde 403 `datos_no_publicos`; lista blanca,
  // sin lotes, análisis, novedades, pluviómetros ni ubicación exacta.
  app.get('/campos/:id/publico', async (req): Promise<CampoDatosPublicos> => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    const row = await getCampoRow(app.db, id);
    if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
    const role = await getActiveRole(app.db, user.id, id, app.clock.now());
    if (!role) {
      // Oculto y sin acceso: no existe. Demo y real no se cruzan.
      if (row.hidden) throw new AppError('not_found', 404, 'Campo no encontrado');
      await assertSameSandbox(app.db, user, id);
    }
    const nivel = row.datosPublicos;
    if (nivel !== 'lluvias' && nivel !== 'basicos') {
      throw new AppError('datos_no_publicos', 403, 'El responsable no comparte datos del campo');
    }

    const now = app.clock.now();
    const startMonth = await getCampaignStartMonth(app.db, id);
    const actual = campanaDe(now, startMonth);
    const anterior = anteriorDe(now, startMonth);
    const [serieActual, serieAnterior, recientes] = await Promise.all([
      getAcumuladosCampanaPorPluviometro(app.db, id, actual),
      getAcumuladosCampanaPorPluviometro(app.db, id, anterior),
      getUltimasLluvias(app.db, id, 60),
    ]);
    const principalActual = principal(serieActual);
    const out: CampoDatosPublicos = {
      nivel,
      lluvias: {
        actual: publica(principalActual),
        anterior: publica(principal(serieAnterior)),
        ultimas: recientes
          .filter((l) => l.pluviometroId === principalActual.pluviometroId)
          .slice(0, PUBLICO_ULTIMAS_LLUVIAS)
          .map((l) => ({ fecha: l.fecha, mm: l.mm })),
      },
    };

    if (nivel === 'basicos') {
      const rows = await app.db
        .selectDistinct({ cultivo: cultivosCampana.cultivo })
        .from(cultivosCampana)
        .innerJoin(lotes, eq(lotes.id, cultivosCampana.loteId))
        .where(and(eq(lotes.campoId, id), eq(cultivosCampana.campana, actual)))
        .orderBy(asc(cultivosCampana.cultivo));
      out.cultivos = rows.map((r) => r.cultivo);
    }
    return out;
  });
};

export default routes;
