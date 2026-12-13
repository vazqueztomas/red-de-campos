import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import autoload from '@fastify/autoload';
import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import type { Clock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { registerErrorHandler } from './http/errors';
import { registerResolveSession } from './modules/auth/session';
import type { Jobs } from './modules/jobs';
import type { Mailer } from './modules/mailer';
import type { Storage } from './modules/storage';
import csrfPlugin from './plugins/csrf';
import depsPlugin from './plugins/deps';

export interface AppDeps {
  config: Config;
  db: Db;
  clock: Clock;
  mailer: Mailer;
  storage: Storage;
  jobs: Jobs;
}

const here = dirname(fileURLToPath(import.meta.url));

/** Construye la app sin `listen`, para poder testear con `app.inject`. */
export async function buildApp(deps: AppDeps) {
  const app = Fastify({
    logger: deps.config.NODE_ENV === 'test' ? false : { level: 'info' },
  });

  registerErrorHandler(app);
  await app.register(depsPlugin, deps);
  await app.register(csrfPlugin);
  await app.register(cookie);
  registerResolveSession(app);

  // Cada módulo expone `routes.ts`; se registran solos bajo /v1 (no se edita app.ts).
  await app.register(autoload, {
    dir: resolve(here, 'modules'),
    matchFilter: /(^|[\\/])routes\.(ts|js)$/,
    dirNameRoutePrefix: false,
    options: { prefix: '/v1' },
  });

  return app;
}
