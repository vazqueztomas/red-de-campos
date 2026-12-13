import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, api } from './api';

function mockFetch(res: Response) {
  const fn = vi.fn().mockResolvedValue(res);
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

async function caught(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    return e as ApiError;
  }
  throw new Error('no falló');
}

describe('api', () => {
  it('agrega X-Requested-With y credentials include', async () => {
    const fn = mockFetch(Response.json({ ok: true }));
    await api('/me');
    const [url, init] = fn.mock.calls[0]!;
    expect(url).toBe('/api/me');
    expect(init.headers['X-Requested-With']).toBe('campos');
    expect(init.credentials).toBe('include');
  });

  it('serializa el body y la query', async () => {
    const fn = mockFetch(Response.json({}, { status: 201 }));
    await api('/campos', { method: 'POST', body: { a: 1 }, query: { x: 'y', z: undefined } });
    const [url, init] = fn.mock.calls[0]!;
    expect(url).toBe('/api/campos?x=y');
    expect(init.body).toBe('{"a":1}');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('tira ApiError con el code del servidor', async () => {
    mockFetch(
      Response.json({ error: { code: 'invalid_credentials', message: 'Mal' } }, { status: 401 }),
    );
    const err = await caught(api('/auth/login', { method: 'POST', body: {} }));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('invalid_credentials');
    expect(err.status).toBe(401);
  });

  it('usa unknown_error si el cuerpo no es JSON', async () => {
    mockFetch(new Response('boom', { status: 502 }));
    const err = await caught(api('/x'));
    expect(err.code).toBe('unknown_error');
    expect(err.status).toBe(502);
  });

  it('network_error si fetch falla', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')));
    const err = await caught(api('/x'));
    expect(err.code).toBe('network_error');
  });

  it('valida la respuesta con el esquema y devuelve undefined en 204', async () => {
    mockFetch(Response.json({ n: 'x' }));
    await expect(api('/x', { schema: z.object({ n: z.number() }) })).rejects.toThrow();
    mockFetch(new Response(null, { status: 204 }));
    expect(await api('/x', { method: 'DELETE' })).toBeUndefined();
  });
});
