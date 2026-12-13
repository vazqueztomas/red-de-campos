import { isDemoEmail } from '@campos/shared/demo';
import type { Mailer, MailTemplate } from '../mailer';
import type { Jobs } from './index';

export const SEND_EMAIL = 'send_email';

export interface SendEmailJob {
  template: MailTemplate;
  to: string;
  data: Record<string, unknown>;
}

/**
 * Registra los procesadores de las colas. Si el envío falla, el handler tira y la cola reintenta
 * (3 veces con backoff, ver `createDbJobs`).
 */
export async function registerWorkers(deps: { jobs: Jobs; mailer: Mailer }): Promise<void> {
  await deps.jobs.work<SendEmailJob>(SEND_EMAIL, async ({ template, to, data }) => {
    // Cuentas demo (dominio reservado .invalid): el email no se manda a ningún lado.
    if (isDemoEmail(to)) return;
    await deps.mailer.send(template, to, data);
  });
}
