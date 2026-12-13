import type { AppDeps } from './app';
import { systemClock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { createPgBossJobs } from './modules/jobs/pgboss';
import { createConsoleMailer } from './modules/mailer';
import { createResendMailer } from './modules/mailer/resend';
import { createLocalStorage } from './modules/storage/local';

/** Dependencias de producción/desarrollo según el env. */
export function createDeps(config: Config, db: Db): AppDeps {
  if (config.MAIL_DRIVER === 'resend' && (!config.RESEND_API_KEY || !config.MAIL_FROM))
    throw new Error('MAIL_DRIVER=resend requiere RESEND_API_KEY y MAIL_FROM');
  if (config.STORAGE_DRIVER !== 'local')
    throw new Error('STORAGE_DRIVER=r2 llega con la tarea 5.6');
  return {
    config,
    db,
    clock: systemClock,
    mailer:
      config.MAIL_DRIVER === 'resend'
        ? createResendMailer({
            apiKey: config.RESEND_API_KEY!,
            from: config.MAIL_FROM!,
            webOrigin: config.WEB_ORIGIN,
          })
        : createConsoleMailer(config.MAIL_OUTBOX_DIR, undefined, config.WEB_ORIGIN),
    storage: createLocalStorage({
      dir: config.UPLOADS_DIR,
      apiOrigin: config.API_ORIGIN,
      secret: config.STORAGE_SIGNING_SECRET,
    }),
    // pg-boss real; `server.ts` lo arranca (`start()`) y registra los workers.
    jobs: createPgBossJobs({ connectionString: config.DATABASE_URL }),
  };
}
