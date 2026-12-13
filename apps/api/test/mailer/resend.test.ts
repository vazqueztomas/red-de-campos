import { describe, expect, it, vi } from 'vitest';
import { createResendMailer } from '../../src/modules/mailer/resend';

function mailer(fetchMock: typeof fetch) {
  return createResendMailer({
    apiKey: 're_test',
    from: 'Red de Campos <avisos@example.com>',
    webOrigin: 'https://app.example.com',
    fetch: fetchMock,
  });
}

describe('driver Resend (fetch mockeado)', () => {
  it('hace POST a /emails con auth y el contenido renderizado', async () => {
    const f = vi.fn(async () => new Response('{"id":"1"}', { status: 200 }));
    await mailer(f as unknown as typeof fetch).send('verify_email', 'ana@test.com', {
      nombre: 'Ana',
      token: 'abc',
    });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test');
    const body = JSON.parse(init.body as string);
    expect(body.to).toEqual(['ana@test.com']);
    expect(body.from).toBe('Red de Campos <avisos@example.com>');
    expect(body.html).toContain('https://app.example.com/verificar-email?token=abc');
  });

  it('un error de la API tira para que el job se reintente', async () => {
    const f = vi.fn(async () => new Response('boom', { status: 500 }));
    await expect(
      mailer(f as unknown as typeof fetch).send('verify_email', 'a@b.com', {
        nombre: 'A',
        token: 't',
      }),
    ).rejects.toThrow(/500/);
  });
});
