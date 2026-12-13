import type { AppDeps } from './app';
import { systemClock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { createFakeJobs } from './modules/jobs';
import { createConsoleMailer } from './modules/mailer';
import { createLocalStorage } from './modules/storage/local';

/** Dependencias de producción/desarrollo según el env. */
export function createDeps(config: Config, db: Db): AppDeps {
  if (config.MAIL_DRIVER !== 'console')
    throw new Error('MAIL_DRIVER=resend llega con la tarea 6.1');
  if (config.STORAGE_DRIVER !== 'local')
    throw new Error('STORAGE_DRIVER=r2 llega con la tarea 5.6');
  return {
    config,
    db,
    clock: systemClock,
    mailer: createConsoleMailer(config.MAIL_OUTBOX_DIR),
    storage: createLocalStorage({
      dir: config.UPLOADS_DIR,
      apiOrigin: config.API_ORIGIN,
      secret: config.STORAGE_SIGNING_SECRET,
    }),
    // Hasta la 6.1 (pg-boss) los jobs son en memoria y no se procesan solos.
    jobs: createFakeJobs(),
  };
}
