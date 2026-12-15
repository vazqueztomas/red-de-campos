import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import type { AppDeps } from '../app';
import type { Clock } from '../clock';
import type { Config } from '../config';
import type { Db } from '../db/client';
import { type ClimaProvider, createNasaPowerProvider } from '../modules/clima/provider';
import type { Jobs } from '../modules/jobs';
import type { Mailer } from '../modules/mailer';
import {
  createArcgisRouting,
  createMetnoForecast,
  type RecorridoProviders,
} from '../modules/recorrido/providers';
import type { Storage } from '../modules/storage';
import { createTrack, type Track } from '../modules/usage/track';

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
    db: Db;
    clock: Clock;
    mailer: Mailer;
    storage: Storage;
    jobs: Jobs;
    clima: ClimaProvider;
    recorrido: RecorridoProviders;
    /** Métrica de uso, no bloqueante: `app.track(userId, campoId, 'ficha_vista')`. */
    track: Track;
  }
}

/** Expone las dependencias inyectadas (`buildApp(deps)`) como decoradores de la instancia. */
export default fp(async (app: FastifyInstance, deps: AppDeps) => {
  app.decorate('config', deps.config);
  app.decorate('db', deps.db);
  app.decorate('clock', deps.clock);
  app.decorate('mailer', deps.mailer);
  app.decorate('storage', deps.storage);
  app.decorate('jobs', deps.jobs);
  app.decorate('clima', deps.clima ?? createNasaPowerProvider());
  app.decorate('recorrido', deps.recorrido ?? recorridoDesdeConfig(deps.config));
  app.decorate('track', createTrack(deps.db, app.log));
  // `notify()` deja el aviso push en la tabla `jobs` dentro de la transacción de la request: acá se
  // lo procesa apenas se responde (en Vercel, vía `waitUntil`), sin esperar al cron diario.
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && reply.statusCode < 400) app.jobs.wake?.();
    return payload;
  });
});

/** Ruteo real solo con clave de servidor de ArcGIS; pronóstico con MET Norway salvo que se apague. */
function recorridoDesdeConfig(config: Config): RecorridoProviders {
  return {
    routing: config.ARCGIS_ROUTING_API_KEY
      ? createArcgisRouting({ apiKey: config.ARCGIS_ROUTING_API_KEY })
      : null,
    forecast:
      config.FORECAST_PROVIDER === 'metno'
        ? createMetnoForecast({ userAgent: `Tranquera/1.0 (+${config.WEB_ORIGIN})` })
        : null,
  };
}
