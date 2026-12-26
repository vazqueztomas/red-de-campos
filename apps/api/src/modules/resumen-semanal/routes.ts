import { ResumenSemanalParams, ResumenSemanalQuery } from '@campos/shared/resumen-semanal';
import type { FastifyPluginAsync } from 'fastify';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { isDemoCampo } from '../demo/scope';
import { armarInforme } from '../informes/data';
import { informePdf } from '../informes/pdf';
import { slugArchivo } from '../informes/routes';
import { resolverSemana, resumenDeSemana, ultimasSemanas } from './service';

const routes: FastifyPluginAsync = async (app) => {
  // GET /v1/campos/:id/resumen-semanal/semanas: las últimas 8 semanas con un resumen de cada una.
  app.get('/campos/:id/resumen-semanal/semanas', async (req, reply) => {
    const user = requireUser(req);
    const { id } = ResumenSemanalParams.parse(req.params);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.export', now);
    const semanas = await Promise.all(
      ultimasSemanas(now).map((s) => resumenDeSemana(app.db, id, s)),
    );
    return reply.header('Cache-Control', 'private, no-store').send({ semanas });
  });

  // GET /v1/campos/:id/resumen-semanal?semana=YYYY-MM-DD: PDF de una semana (lunes a domingo).
  // Se arma al pedirlo con el mismo armado del informe del campo: no hay nada guardado.
  app.get('/campos/:id/resumen-semanal', async (req, reply) => {
    const user = requireUser(req);
    const { id } = ResumenSemanalParams.parse(req.params);
    const { semana } = ResumenSemanalQuery.parse(req.query);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.export', now);
    const s = resolverSemana(semana, now);
    const data = await armarInforme(app.db, {
      campoId: id,
      secciones: ['lluvias', 'novedades'],
      periodo: { desde: s.desde, hasta: s.hasta, campana: null },
      now,
      emitidoPor: user.nombre,
      esDemo: await isDemoCampo(app.db, id),
    });
    if (!req.impersonatedBy) void app.track(user.id, id, 'resumen_semanal_export');
    const pdf = await informePdf(data, { semanal: true });
    return reply
      .header('Cache-Control', 'private, no-store')
      .header('Content-Type', 'application/pdf')
      .header(
        'Content-Disposition',
        `attachment; filename="tranquera-resumen-semanal-${slugArchivo(data.campo.nombre)}-${s.desde}.pdf"`,
      )
      .send(Buffer.from(pdf));
  });
};

export default routes;
