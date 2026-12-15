import { InformeParams, InformeQuery } from '@campos/shared/informes';
import type { FastifyPluginAsync } from 'fastify';
import { authorize } from '../access/authorize';
import { requireUser } from '../auth/session';
import { isDemoCampo } from '../demo/scope';
import { informeCsv } from './csv';
import { armarInforme, resolverPeriodo } from './data';
import { informePdf } from './pdf';
import { buildZip } from './zip';

/** Nombre de archivo seguro (ASCII, sin separadores). */
export function slugArchivo(s: string): string {
  const base = s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return base.slice(0, 40) || 'campo';
}

const routes: FastifyPluginAsync = async (app) => {
  // GET /v1/campos/:id/informe: informe del campo en PDF o CSV (ZIP si hay varias secciones).
  // Solo el responsable (`campo.export`).
  app.get('/campos/:id/informe', async (req, reply) => {
    const user = requireUser(req);
    const { id } = InformeParams.parse(req.params);
    const q = InformeQuery.parse(req.query);
    const now = app.clock.now();
    await authorize(app.db, user.id, id, 'campo.export', now);

    const secciones = [...new Set(q.secciones)];
    const periodo = await resolverPeriodo(app.db, id, q, now);
    const data = await armarInforme(app.db, {
      campoId: id,
      secciones,
      periodo,
      now,
      emitidoPor: user.nombre,
      esDemo: await isDemoCampo(app.db, id),
    });
    if (!req.impersonatedBy) void app.track(user.id, id, 'informe_export');

    const nombre = `tranquera-informe-${slugArchivo(data.campo.nombre)}-${now.toISOString().slice(0, 10)}`;
    reply.header('Cache-Control', 'private, no-store');

    if (q.formato === 'pdf') {
      const pdf = await informePdf(data);
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${nombre}.pdf"`)
        .send(Buffer.from(pdf));
    }

    const archivos = Object.values(informeCsv(data)).filter((a) => a !== undefined);
    if (archivos.length === 1) {
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${nombre}-${archivos[0]!.nombre}"`)
        .send(archivos[0]!.contenido);
    }
    const zip = buildZip(
      archivos.map((a) => ({ name: a.nombre, data: Buffer.from(a.contenido, 'utf8') })),
      now,
    );
    return reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="${nombre}.zip"`)
      .send(zip);
  });
};

export default routes;
