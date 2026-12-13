import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../http/errors';
import { recordCronRun } from './record';

/** Comparación en tiempo constante (se comparan los sha256 para igualar los largos). */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

const routes: FastifyPluginAsync = async (app) => {
  // Vercel Cron llama con GET y `Authorization: Bearer <CRON_SECRET>`. En el plan Hobby corre como
  // mucho una vez por día: este endpoint corre los crons registrados (aviso de vencimientos) y
  // levanta lo que haya quedado pendiente en la cola de jobs.
  app.get('/cron/daily', async (req) => {
    const secret = app.config.CRON_SECRET;
    const header = req.headers.authorization ?? '';
    if (!secret || !safeEqual(header, `Bearer ${secret}`)) {
      throw new AppError('unauthorized', 401, 'No autorizado');
    }
    const counts = await app.jobs.runDaily();
    await recordCronRun(
      app.db,
      'daily',
      counts.scheduledFailed === 0,
      { ...counts },
      app.clock.now(),
    );
    return { ok: true, ...counts };
  });
};

export default routes;
