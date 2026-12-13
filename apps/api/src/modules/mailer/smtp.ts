import nodemailer, { type Transporter } from 'nodemailer';
import type { Mailer } from './index';
import { renderEmail } from './templates';

export interface SmtpMailerOptions {
  host: string;
  port: number;
  /** Remitente, p. ej. `Red de Campos <avisos@campos.local>`. */
  from: string;
  webOrigin: string;
  user?: string;
  pass?: string;
  /** Inyectable para tests: nunca se abre una conexión real desde ahí. */
  transporter?: Pick<Transporter, 'sendMail'>;
}

/**
 * Driver SMTP (nodemailer). SOLO para el stack local (Mailpit); en producción se usa Resend.
 * Cualquier error de envío tira, para que el job se reintente igual que con Resend.
 */
export function createSmtpMailer(opts: SmtpMailerOptions): Mailer {
  const transporter =
    opts.transporter ??
    nodemailer.createTransport({
      host: opts.host,
      port: opts.port,
      secure: false,
      ignoreTLS: true,
      auth: opts.user ? { user: opts.user, pass: opts.pass ?? '' } : undefined,
    });
  return {
    async send(template, to, data) {
      const { subject, html, text } = renderEmail(template, data, opts.webOrigin);
      await transporter.sendMail({ from: opts.from, to, subject, html, text });
    },
  };
}
