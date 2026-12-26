import { type PulverizarDto, PulverizarParams } from '@campos/shared/pulverizar';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../http/errors';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { getCampoRow } from '../campos/queries';
import { horasDeCelda } from '../pronostico/service';
import { evaluarHoras, proximaVentana } from './semaforo';

const routes: FastifyPluginAsync = async (app) => {
  /**
   * GET /v1/campos/:id/pulverizar
   * Semáforo orientativo para pulverizar: viento, lluvia, humedad y temperatura del pronóstico
   * (MET Noruega) en el campo, hora por hora. Es una guía, no reemplaza la etiqueta del producto
   * ni al asesor. Pide la celda de 0,1° y no la ubicación exacta.
   */
  app.get('/campos/:id/pulverizar', async (req, reply): Promise<PulverizarDto> => {
    const user = requireUser(req);
    const { id } = PulverizarParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.read_full', now);
    const row = await getCampoRow(app.db, id);
    if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
    reply.header('Cache-Control', 'private, no-store');

    const fp = app.recorrido.forecast;
    const [lng, lat] = row.location.coordinates as [number, number];
    const crudas = fp ? await horasDeCelda(app, fp, fp.celdaDe({ lat, lng }), now) : null;
    if (!fp || !crudas) return { ahora: null, horas: [], proximaVentana: null, fuente: null };
    const horas = evaluarHoras(crudas, now);
    return {
      ahora: horas[0] ?? null,
      horas,
      proximaVentana: proximaVentana(horas),
      fuente: fp.fuente,
    };
  });
};

export default routes;
