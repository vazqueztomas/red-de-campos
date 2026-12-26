// Entry de la API en Vercel (Vercel Function de Node, Fluid compute). Ver DEPLOY-VERCEL.md.
// No se usa tal cual: `scripts/build-vercel.mjs` lo empaqueta en `dist/vercel/index.mjs` (con las
// rutas registradas de forma estática) y `api/index.mjs` lo reexporta.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { attachDatabasePool, waitUntil } from '@vercel/functions';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db/client';
import { createDeps } from './deps';
import { registerClima } from './modules/clima/cron';
import { registerWorkers } from './modules/jobs/workers';
import { registerLluviaEstimada } from './modules/lluvia-estimada/cron';
import { registerNdvi } from './modules/ndvi/register';
import { registerPush } from './modules/push/register';
import { registerExpiryCron } from './modules/vencimientos';

// Pocas conexiones por instancia: Fluid reusa la instancia entre pedidos concurrentes y Neon
// (pooler) reparte las conexiones reales.
const POOL_MAX = 3;

// Vercel pisa X-Forwarded-For con la IP real del cliente: `req.ip` tiene que salir de ahí.
process.env.TRUST_PROXY ??= 'true';

async function init(): Promise<FastifyInstance> {
  const config = loadConfig();
  const { db, pool } = createDb(config.DATABASE_URL, { max: POOL_MAX });
  // Cierra las conexiones ociosas antes de que Vercel suspenda la instancia.
  attachDatabasePool(pool);
  // Lo diferido (p. ej. el envío de emails) sigue corriendo después de responder.
  const deps = createDeps(config, db, { defer: (p: Promise<unknown>) => waitUntil(p) });
  await registerWorkers(deps);
  const app = await buildApp(deps);
  await registerExpiryCron(app);
  await registerPush(app);
  await registerClima(app);
  await registerLluviaEstimada(app);
  await registerNdvi(app);
  await app.ready();
  return app;
}

let appPromise: Promise<FastifyInstance> | undefined;

/** Una app por instancia (cold start); si la inicialización falla, el próximo pedido reintenta. */
export function getApp(): Promise<FastifyInstance> {
  appPromise ??= init().catch((err) => {
    appPromise = undefined;
    throw err;
  });
  return appPromise;
}

/** Handler de Node (`(req, res)`): le pasa el pedido al servidor HTTP interno de Fastify. */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApp();
  await new Promise<void>((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    app.server.emit('request', req, res);
  });
}
