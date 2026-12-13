import type { AppDeps } from './app';
import { systemClock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { createPgBossJobs } from './modules/jobs/pgboss';
import { createConsoleMailer } from './modules/mailer';
import { createResendMailer } from './modules/mailer/resend';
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
  if (config.MAIL_DRIVER === 'resend' && (!config.RESEND_API_KEY || !config.MAIL_FROM))
    throw new Error('MAIL_DRIVER=resend requiere RESEND_API_KEY y MAIL_FROM');
  return {
    config,
    db,
    clock: systemClock,
    mailer:
      config.MAIL_DRIVER === 'resend'
        ? createResendMailer({
            apiKey: config.RESEND_API_KEY as string,
            from: config.MAIL_FROM as string,
            webOrigin: config.WEB_ORIGIN,
          })
        : createConsoleMailer(config.MAIL_OUTBOX_DIR, undefined, config.WEB_ORIGIN),
    storage: createStorage(config),
    // pg-boss real; `server.ts` lo arranca (`start()`) y registra los workers.
    jobs: createPgBossJobs({ connectionString: config.DATABASE_URL }),
  };
}
