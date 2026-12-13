import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config';
import { createSmtpMailer } from '../../src/modules/mailer/smtp';

function mailer(sendMail: ReturnType<typeof vi.fn>) {
  return createSmtpMailer({
    host: 'mailpit',
    port: 1025,
    from: 'Red de Campos <avisos@campos.local>',
    webOrigin: 'http://localhost:3000',
    transporter: { sendMail } as never,
  });
}

describe('driver SMTP (transporter mockeado)', () => {
  it('envía el email renderizado con remitente, destinatario y links', async () => {
    const sendMail = vi.fn().mockResolvedValue({});
    await mailer(sendMail).send('verify_email', 'ana@test.com', { nombre: 'Ana', token: 'abc' });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const msg = sendMail.mock.calls[0]![0];
    expect(msg.from).toBe('Red de Campos <avisos@campos.local>');
    expect(msg.to).toBe('ana@test.com');
    expect(msg.subject).toContain('Confirmá tu email');
    expect(msg.html).toContain('http://localhost:3000/verificar-email?token=abc');
    expect(msg.text).toContain('http://localhost:3000/verificar-email?token=abc');
  });

  it('un error de SMTP tira para que el job se reintente', async () => {
    const sendMail = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(
      mailer(sendMail).send('verify_email', 'ana@test.com', { nombre: 'Ana', token: 'abc' }),
    ).rejects.toThrow('ECONNREFUSED');
  });

  it('datos inválidos para la plantilla tiran sin enviar', async () => {
    const sendMail = vi.fn();
    await expect(mailer(sendMail).send('verify_email', 'ana@test.com', {})).rejects.toThrow();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('la config exige SMTP_HOST con MAIL_DRIVER=smtp y acepta el puerto opcional', () => {
    const env = { DATABASE_URL: 'postgres://u:p@h/d', MAIL_DRIVER: 'smtp' };
    expect(() => loadConfig(env)).toThrow(/SMTP_HOST/);
    const c = loadConfig({ ...env, SMTP_HOST: 'mailpit' });
    expect(c.SMTP_HOST).toBe('mailpit');
    expect(c.SMTP_PORT).toBeUndefined(); // el default (1025) se aplica al crear el driver
  });
});
