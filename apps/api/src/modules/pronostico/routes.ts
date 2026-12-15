import { COUNTRY_BBOX, isInsideCountry } from '@campos/shared/country-bbox';
import { type PronosticoDto, PronosticoQuery } from '@campos/shared/lluvias-zona';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../http/errors';
import { getActiveRole } from '../access/authorize';
import { createRateLimiter } from '../auth/rate-limit';
import { requireUser } from '../auth/session';
import { getCampoRow } from '../campos/queries';
import { assertSameSandbox } from '../demo/scope';
import { lluviaPrevista } from '../recorrido/providers';
import { diasDePronostico, tramosDeCelda } from './service';

const routes: FastifyPluginAsync = async (app) => {
  /**
   * GET /v1/pronostico?campoId=… | ?lat=…&lng=…
   * Lluvia prevista de los próximos días en un campo o en un punto del mapa. Con acceso al campo
   * se usa su ubicación real; sin acceso, la pública (zona aproximada). Al proveedor solo se le
   * pide el centro de una celda de 0,1°, nunca el punto exacto.
   */
  app.get('/pronostico', async (req): Promise<PronosticoDto> => {
    const user = requireUser(req);
    const q = PronosticoQuery.parse(req.query);
    const now = app.clock.now();

    let lat: number;
    let lng: number;
    let nombre: string | null = null;
    let aproximado = false;
    if (q.campoId) {
      const row = await getCampoRow(app.db, q.campoId);
      if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
      const role = await getActiveRole(app.db, user.id, q.campoId, now);
      if (!role) {
        if (row.hidden) throw new AppError('not_found', 404, 'Campo no encontrado');
        await assertSameSandbox(app.db, user, q.campoId);
      }
      const coords = (role ? row.location : row.locationPublic).coordinates;
      [lng, lat] = coords as [number, number];
      nombre = row.name;
      aproximado = !role;
    } else {
      lat = q.lat!;
      lng = q.lng!;
      if (!Object.keys(COUNTRY_BBOX).some((c) => isInsideCountry(c, lat, lng))) {
        throw new AppError(
          'location_out_of_country',
          400,
          'Ese punto está fuera de la zona cubierta',
        );
      }
      await createRateLimiter(app, {
        name: 'pronostico-punto',
        max: 60,
        windowMs: 3_600_000,
        message: 'Miraste muchos puntos seguidos, probá de nuevo en un rato',
      }).hit(user.id);
    }

    const fp = app.recorrido.forecast;
    if (!fp) {
      return {
        lugar: { tipo: q.campoId ? 'campo' : 'punto', nombre, lat, lng, aproximado },
        dias: [],
        mm3d: null,
        mm7d: null,
        fuente: null,
      };
    }
    const celda = fp.celdaDe({ lat, lng });
    const tramos = await tramosDeCelda(app, fp, celda, now);
    return {
      lugar: { tipo: q.campoId ? 'campo' : 'punto', nombre, ...celda, aproximado },
      dias: tramos ? diasDePronostico(tramos, now) : [],
      mm3d: tramos ? lluviaPrevista(tramos, now, 72) : null,
      mm7d: tramos ? lluviaPrevista(tramos, now, 168) : null,
      fuente: tramos ? fp.fuente : null,
    };
  });
};

export default routes;
