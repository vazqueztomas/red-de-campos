import { describe, expect, it } from 'vitest';
import { buildTestApp } from './helpers';

async function app() {
  return buildTestApp({
    setup(a) {
      for (const m of ['post', 'put', 'patch', 'delete'] as const) {
        a[m]('/t/mut', async () => ({ ok: true }));
      }
      a.get('/t/read', async () => ({ ok: true }));
    },
  });
}

describe('CSRF', () => {
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'] as const)(
    '%s sin X-Requested-With → 403 csrf',
    async (method) => {
      const a = await app();
      const res = await a.inject({ method, url: '/t/mut' });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('csrf');
      await a.close();
    },
  );

  it('header incorrecto → 403', async () => {
    const a = await app();
    const res = await a.inject({
      method: 'POST',
      url: '/t/mut',
      headers: { 'x-requested-with': 'otra-cosa' },
    });
    expect(res.statusCode).toBe(403);
    await a.close();
  });

  it('header correcto sin Origin → pasa', async () => {
    const a = await app();
    const res = await a.inject({
      method: 'POST',
      url: '/t/mut',
      headers: { 'x-requested-with': 'campos' },
    });
    expect(res.statusCode).toBe(200);
    await a.close();
  });

  it('header correcto con Origin permitido → pasa', async () => {
    const a = await app();
    const res = await a.inject({
      method: 'DELETE',
      url: '/t/mut',
      headers: { 'x-requested-with': 'campos', origin: 'http://localhost:3000' },
    });
    expect(res.statusCode).toBe(200);
    await a.close();
  });

  it('Origin fuera de la allowlist → 403 aunque tenga el header', async () => {
    const a = await app();
    const res = await a.inject({
      method: 'POST',
      url: '/t/mut',
      headers: { 'x-requested-with': 'campos', origin: 'https://evil.example' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('csrf');
    await a.close();
  });

  it('las lecturas no exigen el header', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/t/read' });
    expect(res.statusCode).toBe(200);
    await a.close();
  });

  it('excepción: PUT a la URL firmada del storage local', async () => {
    const a = await app();
    const res = await a.inject({ method: 'PUT', url: '/v1/uploads/local/campos/x/foto.png' });
    // La ruta real responde (clave inválida), pero no 403 csrf.
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_key');
    await a.close();
  });
});
