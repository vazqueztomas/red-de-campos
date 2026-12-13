import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../src/http/errors';
import { buildTestApp } from './helpers';

async function app() {
  return buildTestApp({
    setup(a) {
      a.get('/t/app-error', async () => {
        throw new AppError('forbidden', 403, 'No podés hacer esto');
      });
      a.post('/t/zod', async (req) => z.object({ n: z.number().int() }).parse(req.body));
      a.get('/t/boom', async () => {
        throw new Error('secreto interno');
      });
    },
  });
}

describe('envelope de errores', () => {
  it('AppError → { error: { code, message } } con su status', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/t/app-error' });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: { code: 'forbidden', message: 'No podés hacer esto' } });
    await a.close();
  });

  it('ZodError → 400 validation_error con el detalle', async () => {
    const a = await app();
    const res = await a.inject({
      method: 'POST',
      url: '/t/zod',
      headers: { 'x-requested-with': 'campos' },
      payload: { n: 'x' },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('validation_error');
    expect(body.error.details[0].path).toEqual(['n']);
    await a.close();
  });

  it('ruta inexistente → 404 not_found', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/v1/nada' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    await a.close();
  });

  it('JSON inválido → 400 bad_request', async () => {
    const a = await app();
    const res = await a.inject({
      method: 'POST',
      url: '/t/zod',
      headers: { 'content-type': 'application/json', 'x-requested-with': 'campos' },
      payload: '{no es json',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('bad_request');
    await a.close();
  });

  it('error inesperado → 500 internal_error sin filtrar el mensaje', async () => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: '/t/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('internal_error');
    expect(res.body).not.toContain('secreto interno');
    await a.close();
  });
});
