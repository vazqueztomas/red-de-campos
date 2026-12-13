import { createHash } from 'node:crypto';
import { campanaDe } from '@campos/shared/campana';
import type { Ficha } from '@campos/shared/ficha';
import { UuidSchema } from '@campos/shared/ids';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { campoMembers } from '../../db/schema';
import { AppError } from '../../http/errors';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getAcumuladosCampanaPorPluviometro, getCampaignStartMonth } from '../lluvias/acumulados';
import { getUltimasLluvias, listPluviometros } from '../lluvias/service';
import { getLotesConCultivoActual } from '../lotes/queries';
import { getUltimasNovedades } from '../novedades/service';
import { getUltimoAnalisisPorLote, serializeAnalisis } from '../suelo/service';
import { getCampoRow } from './queries';
import { toFullCampo } from './serializers';

export const FICHA_LLUVIAS = 60;
export const FICHA_NOVEDADES = 20;

const IdParams = z.object({ id: UuidSchema });

/** Campaña anterior a la de `now` (se resta un año desde el día 1 del mes para evitar el 29/02). */
function campanaAnteriorDe(now: Date, startMonth: number): string {
  return campanaDe(new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1)), startMonth);
}

/** Arma la ficha completa. El llamador ya autorizó `campo.read_full` y pasa el rol vigente. */
export async function buildFicha(
  app: FastifyInstance,
  campoId: string,
  role: Ficha['role'],
  expiresAt: Date | null,
): Promise<Ficha> {
  const now = app.clock.now();
  const startMonth = await getCampaignStartMonth(app.db, campoId);
  const actual = campanaDe(now, startMonth);
  const anterior = campanaAnteriorDe(now, startMonth);

  const [row, lotes, analisis, lluvias, acumActual, acumAnterior, novedades, pluvios] =
    await Promise.all([
      getCampoRow(app.db, campoId),
      getLotesConCultivoActual(app.db, campoId, actual),
      getUltimoAnalisisPorLote(app.db, campoId),
      getUltimasLluvias(app.db, campoId, FICHA_LLUVIAS),
      getAcumuladosCampanaPorPluviometro(app.db, campoId, actual),
      getAcumuladosCampanaPorPluviometro(app.db, campoId, anterior),
      getUltimasNovedades(app.db, app.storage, campoId, FICHA_NOVEDADES),
      listPluviometros(app.db, campoId),
    ]);
  if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');

  return {
    generatedAt: now.toISOString(),
    campo: toFullCampo(row, role),
    role,
    expiresAt: expiresAt?.toISOString() ?? null,
    // Las filas llevan `Date`; el JSON las emite como ISO (ver FichaSchema).
    lotes: lotes as unknown as Ficha['lotes'],
    ultimoAnalisisPorLote: await Promise.all(
      analisis.map((a) => serializeAnalisis(app.storage, a)),
    ),
    ultimasLluvias: lluvias as unknown as Ficha['ultimasLluvias'],
    pluviometros: pluvios.map((p) => ({ id: p.id, name: p.name })),
    acumulados: {
      campanaActual: actual,
      campanaAnterior: anterior,
      actual: acumActual,
      anterior: acumAnterior,
    },
    ultimasNovedades: novedades,
  };
}

/**
 * ETag fuerte sobre los datos SIN `generatedAt` y SIN las URLs firmadas (cambian en cada request
 * porque llevan su propio vencimiento); las claves de archivo sí entran.
 */
export function fichaEtag(f: Ficha): string {
  const { generatedAt: _g, ...rest } = f;
  const stable = {
    ...rest,
    ultimoAnalisisPorLote: f.ultimoAnalisisPorLote.map((a) => ({ ...a, pdfUrl: null })),
    ultimasNovedades: f.ultimasNovedades.map((n) => ({
      ...n,
      fotos: n.fotos.map((p) => ({ key: p.key })),
    })),
  };
  return `"${createHash('sha256').update(JSON.stringify(stable)).digest('base64url')}"`;
}

/** True si algún valor de `If-None-Match` (o `*`) coincide con el ETag. */
function noneMatch(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header.split(',').some((t) => {
    const v = t.trim();
    return v === '*' || v.replace(/^W\//, '') === etag;
  });
}

export const fichaRoutes: FastifyPluginAsync = async (app) => {
  // GET /v1/campos/:id/ficha: todo lo de la ficha completa en una llamada, con ETag.
  app.get('/campos/:id/ficha', async (req, reply) => {
    const user = requireUser(req);
    const { id } = IdParams.parse(req.params);
    const role = await authorize(app.db, user.id, id, 'campo.read_full', app.clock.now());
    const [member] = await app.db
      .select({ expiresAt: campoMembers.expiresAt })
      .from(campoMembers)
      .where(and(eq(campoMembers.campoId, id), eq(campoMembers.userId, user.id)));

    const ficha = await buildFicha(app, id, role, member?.expiresAt ?? null);
    // Lo que se mira en "ver como" (super admin) no cuenta en las métricas.
    if (!req.impersonatedBy) void app.track(user.id, id, 'ficha_vista');

    const etag = fichaEtag(ficha);
    reply.header('Cache-Control', 'private, no-cache').header('ETag', etag);
    if (noneMatch(req.headers['if-none-match'], etag)) return reply.status(304).send();
    return ficha;
  });
};
