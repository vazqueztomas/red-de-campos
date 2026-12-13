import { UPLOAD_RULES } from '@campos/shared/uploads';
import type { AppDeps } from './app';
import { systemClock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { createDbJobs, type DbJobs } from './modules/jobs/db';
import { createConsoleMailer, createOffMailer, type Mailer } from './modules/mailer';
import { createResendMailer } from './modules/mailer/resend';
import { createSmtpMailer } from './modules/mailer/smtp';
import type { Storage } from './modules/storage';
import { createBlobStorage } from './modules/storage/blob';
import { createLocalStorage } from './modules/storage/local';
import { createR2Storage } from './modules/storage/r2';

function createMailer(config: Config): Mailer {
  if (config.MAIL_DRIVER === 'off') return createOffMailer();
  if (config.MAIL_DRIVER === 'resend') {
    return createResendMailer({
      apiKey: config.RESEND_API_KEY as string,
      from: config.MAIL_FROM as string,
      webOrigin: config.WEB_ORIGIN,
    });
  }
  if (config.MAIL_DRIVER === 'smtp') {
    return createSmtpMailer({
      host: config.SMTP_HOST as string,
      port: config.SMTP_PORT ?? 1025,
      from: config.MAIL_FROM ?? 'Tranquera <avisos@campos.local>',
      webOrigin: config.WEB_ORIGIN,
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
    });
  }
  return createConsoleMailer(config.MAIL_OUTBOX_DIR, undefined, config.WEB_ORIGIN);
}

function createStorage(config: Config): Storage {
  if (config.STORAGE_DRIVER === 'blob') {
    const rules = Object.values(UPLOAD_RULES);
    return createBlobStorage({
      allowedContentTypes: [...new Set(rules.flatMap((r) => [...r.contentTypes]))],
      maximumSizeInBytes: Math.max(...rules.map((r) => r.maxBytes)),
      token: config.BLOB_READ_WRITE_TOKEN,
    });
  }
  if (config.STORAGE_DRIVER === 'r2') {
    return createR2Storage({
      accountId: config.R2_ACCOUNT_ID as string,
      accessKeyId: config.R2_ACCESS_KEY_ID as string,
      secretAccessKey: config.R2_SECRET_ACCESS_KEY as string,
      bucket: config.R2_BUCKET as string,
      endpoint: config.R2_ENDPOINT,
      publicEndpoint: config.R2_PUBLIC_ENDPOINT,
      forcePathStyle: config.R2_FORCE_PATH_STYLE,
    });
  }
  return createLocalStorage({
    dir: config.UPLOADS_DIR,
    apiOrigin: config.API_ORIGIN,
    secret: config.STORAGE_SIGNING_SECRET,
  });
}

export interface CreateDepsOptions {
  /**
   * Cómo seguir procesando jobs después de responder: `waitUntil` en Vercel; en el servidor Node,
   * disparar y olvidar. Sin esto, lo encolado espera al intervalo o al cron diario.
   */
  defer?: (p: Promise<unknown>) => void;
}

/** Dependencias de producción/desarrollo según el env. */
export function createDeps(
  config: Config,
  db: Db,
  opts: CreateDepsOptions = {},
): AppDeps & { jobs: DbJobs } {
  if (config.MAIL_DRIVER === 'resend' && (!config.RESEND_API_KEY || !config.MAIL_FROM))
    throw new Error('MAIL_DRIVER=resend requiere RESEND_API_KEY y MAIL_FROM');
  return {
    config,
    db,
    clock: systemClock,
    mailer: createMailer(config),
    storage: createStorage(config),
    // Cola sobre la tabla `jobs`; el punto de entrada registra los workers y el cron diario.
    jobs: createDbJobs({ db, clock: systemClock, defer: opts.defer }),
  };
}
