import {
  type RecorridoCampoDto,
  RecorridoCamposQuery,
  RecorridoDatosQuery,
} from '@campos/shared/recorrido';
import { and, asc, eq, gt, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { campoMembers, campos, lluvias } from '../../db/schema';
import { requireUser } from '../auth/session';
import { selectCampos } from '../campos/queries';
import { addDays, hoyAr } from '../clima/series';
import { getRecorridoDatos } from './service';

const routes: FastifyPluginAsync = async (app) => {
  /**
   * GET /v1/me/recorrido/campos?dias=5
   * Los campos a los que tengo acceso vigente (cualquier rol: leer la ficha completa incluye la
   * ubicación real), con la lluvia cargada en los últimos `dias` días. Alimenta el planificador
   * de recorridos; el orden se calcula en el cliente.
   */
  app.get('/me/recorrido/campos', async (req) => {
    const user = requireUser(req);
    const { dias } = RecorridoCamposQuery.parse(req.query);
    const now = app.clock.now();

    const memberships = await app.db
      .select({
        campoId: campoMembers.campoId,
        role: campoMembers.role,
        expiresAt: campoMembers.expiresAt,
      })
      .from(campoMembers)
      .where(
        and(
          eq(campoMembers.userId, user.id),
          or(isNull(campoMembers.expiresAt), gt(campoMembers.expiresAt, now)),
        ),
      );
    if (memberships.length === 0) return { dias, items: [] };
    const ids = memberships.map((m) => m.campoId);

    const rows = await selectCampos(app.db)
      .where(and(isNull(campos.deletedAt), inArray(campos.id, ids)))
      .orderBy(asc(campos.name), asc(campos.id));

    // Lluvia reciente: por día se promedian los pluviómetros del campo y después se suma.
    const desde = addDays(hoyAr(now), -(dias - 1));
    const porDia = app.db
      .select({
        campoId: lluvias.campoId,
        fecha: lluvias.fecha,
        mm: sql<number>`avg(${lluvias.mm})`.as('mm'),
      })
      .from(lluvias)
      .where(and(inArray(lluvias.campoId, ids), gte(lluvias.fecha, desde)))
      .groupBy(lluvias.campoId, lluvias.fecha)
      .as('por_dia');
    const lluviaRows = await app.db
      .select({
        campoId: porDia.campoId,
        mm: sql<number>`sum(${porDia.mm})::float8`,
        ultima: sql<string>`max(${porDia.fecha})`,
      })
      .from(porDia)
      .groupBy(porDia.campoId);
    const lluviaPor = new Map(lluviaRows.map((r) => [r.campoId, r]));
    const byId = new Map(memberships.map((m) => [m.campoId, m]));

    const items: RecorridoCampoDto[] = rows.map((r) => {
      const m = byId.get(r.id)!;
      const ll = lluviaPor.get(r.id);
      const loc = r.location.coordinates;
      return {
        id: r.id,
        name: r.name,
        localidad: r.localidad,
        area1Name: r.area1Name ?? null,
        lat: loc[1]!,
        lng: loc[0]!,
        role: m.role,
        expiresAt: m.expiresAt?.toISOString() ?? null,
        lluviaMm: ll ? Math.round(ll.mm * 10) / 10 : null,
        ultimaLluvia: ll?.ultima ?? null,
      };
    });
    return { dias, items };
  });

  /**
   * GET /v1/me/recorrido/datos?ids=a,b,c&lat=..&lng=..
   * Distancias y tiempos por camino entre los campos elegidos (y el punto de salida), más la
   * lluvia prevista. Cada dato lleva su fuente; si el ruteo o el pronóstico fallan, las
   * distancias vuelven a ser estimadas y el pronóstico queda vacío.
   */
  app.get('/me/recorrido/datos', async (req) => {
    const user = requireUser(req);
    const q = RecorridoDatosQuery.parse(req.query);
    return getRecorridoDatos(app, app.recorrido, user.id, q);
  });
};

export default routes;
