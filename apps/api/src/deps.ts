import type { AppDeps } from './app';
import { systemClock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { createFakeJobs } from './modules/jobs';
import { createConsoleMailer } from './modules/mailer';
import type { Storage } from './modules/storage';
import { createLocalStorage } from './modules/storage/local';
import { createR2Storage } from './modules/storage/r2';

function createStorage(config: Config): Storage {
  if (config.STORAGE_DRIVER === 'r2') {
    return createR2Storage({
      accountId: config.R2_ACCOUNT_ID as string,
      accessKeyId: config.R2_ACCESS_KEY_ID as string,
      secretAccessKey: config.R2_SECRET_ACCESS_KEY as string,
      bucket: config.R2_BUCKET as string,
    });
  }
  return createLocalStorage({
    dir: config.UPLOADS_DIR,
    apiOrigin: config.API_ORIGIN,
    secret: config.STORAGE_SIGNING_SECRET,
  });
}

/** Dependencias de producción/desarrollo según el env. */
export function createDeps(config: Config, db: Db): AppDeps {
  if (config.MAIL_DRIVER !== 'console')
    throw new Error('MAIL_DRIVER=resend llega con la tarea 6.1');
  return {
    config,
    db,
    clock: systemClock,
    mailer: createConsoleMailer(config.MAIL_OUTBOX_DIR),
    storage: createStorage(config),
    // Hasta la 6.1 (pg-boss) los jobs son en memoria y no se procesan solos.
    jobs: createFakeJobs(),
  };
}
