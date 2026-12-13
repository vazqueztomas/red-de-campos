import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { renderEmail } from './templates';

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
  /** Contenido renderizado con las plantillas (asunto, texto y links por nombre). */
  subject?: string;
  text?: string;
  links?: Record<string, string>;
}

/** Driver `console`: escribe cada email (datos + render) como JSON en `dir` (por defecto `.mail-outbox/`). */
export function createConsoleMailer(
  dir: string,
  now: () => Date = () => new Date(),
  webOrigin = 'http://localhost:3000',
): Mailer {
  const abs = resolve(dir);
  return {
    async send(template, to, data) {
      await mkdir(abs, { recursive: true });
      const sentAt = now().toISOString();
      // El driver console es tolerante: con datos que no cumplen el contrato, guarda solo el crudo.
      let rendered: Pick<OutboxMail, 'subject' | 'text' | 'links'> = {};
      try {
        const { subject, text, links } = renderEmail(template, data, webOrigin);
        rendered = { subject, text, links };
      } catch {}
      const mail: OutboxMail = { template, to, data, sentAt, ...rendered };
      const file = `${sentAt.replace(/[:.]/g, '-')}-${template}-${randomUUID().slice(0, 8)}.json`;
      await writeFile(join(abs, file), `${JSON.stringify(mail, null, 2)}\n`);
    },
  };
}
