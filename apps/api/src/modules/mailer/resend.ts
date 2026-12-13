import type { Mailer } from './index';
import { renderEmail } from './templates';

export interface ResendMailerOptions {
  apiKey: string;
  /** Remitente, p. ej. `Red de Campos <avisos@dominio.com>`. */
  from: string;
  webOrigin: string;
  /** Inyectable para tests: nunca se envía un email real desde ahí. */
  fetch?: typeof fetch;
  baseUrl?: string;
}

/** Driver Resend (API HTTP). Cualquier respuesta no 2xx tira, para que el job se reintente. */
export function createResendMailer(opts: ResendMailerOptions): Mailer {
  const doFetch = opts.fetch ?? fetch;
  const url = `${opts.baseUrl ?? 'https://api.resend.com'}/emails`;
  return {
    async send(template, to, data) {
      const { subject, html, text } = renderEmail(template, data, opts.webOrigin);
      const res = await doFetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${opts.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ from: opts.from, to: [to], subject, html, text }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Resend respondió ${res.status}: ${body.slice(0, 300)}`);
      }
    },
  };
}
