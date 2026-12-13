import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export type MailTemplate =
  | 'verify_email'
  | 'reset_password'
  | 'access_requested'
  | 'access_decided'
  | 'invitation'
  | 'access_expiring';

export interface Mailer {
  send(template: MailTemplate, to: string, data: Record<string, unknown>): Promise<void>;
}

export interface OutboxMail {
  template: MailTemplate;
  to: string;
  data: Record<string, unknown>;
  sentAt: string;
}

/** Driver `console`: escribe cada email como JSON en `dir` (por defecto `.mail-outbox/`). */
export function createConsoleMailer(dir: string, now: () => Date = () => new Date()): Mailer {
  const abs = resolve(dir);
  return {
    async send(template, to, data) {
      await mkdir(abs, { recursive: true });
      const sentAt = now().toISOString();
      const mail: OutboxMail = { template, to, data, sentAt };
      const file = `${sentAt.replace(/[:.]/g, '-')}-${template}-${randomUUID().slice(0, 8)}.json`;
      await writeFile(join(abs, file), `${JSON.stringify(mail, null, 2)}\n`);
    },
  };
}
