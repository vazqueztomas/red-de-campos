// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { clearOfflineData, getDb } from '@/lib/offline';
import { guardarFicha, leerFicha } from '@/lib/offline/fichas';
import { useFicha } from './use-ficha';

// El esquema real se cubre en packages/shared; acá importa el flujo de caché.
vi.mock('@campos/shared/ficha', () => ({
  FichaSchema: {
    parse: (x: unknown) => x,
    safeParse: (x: unknown) => ({ success: true, data: x }),
  },
}));
const apiMock = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  api: (...a: unknown[]) => apiMock(...a),
}));

const CAMPO = '11111111-1111-4111-8111-111111111111';
const fx = (name: string) => ({ campo: { name }, role: 'lector' });
const SAVED = '2026-03-04T10:30:00.000Z';

/** Simula `api()` devolviendo 200 con ETag. */
const ok200 = (data: unknown, etag: string | null) =>
  apiMock.mockImplementationOnce(async (_p: string, o: { onResponse?: (r: Response) => void }) => {
    o.onResponse?.(new Response(null, { headers: etag ? { ETag: etag } : {} }));
    return data;
  });

beforeEach(async () => {
  apiMock.mockReset();
  await clearOfflineData();
});
afterEach(cleanup);

describe('useFicha con caché IndexedDB', () => {
  it('sin copia: pide a la red, guarda con su etag y no marca fromCache', async () => {
    ok200(fx('A'), '"e1"');
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.fromCache).toBe(false);
    expect(apiMock.mock.calls[0]?.[1]?.headers).toEqual({});
    await waitFor(async () => expect((await leerFicha(CAMPO))?.etag).toBe('"e1"'));
  });

  it('cache hit: muestra la copia al instante y revalida con If-None-Match', async () => {
    await guardarFicha(CAMPO, fx('Vieja'), '"e1"', new Date(SAVED));
    let release: (v: unknown) => void = () => undefined;
    apiMock.mockImplementationOnce(() => new Promise((r) => (release = r)));
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.fromCache).toBe(true);
    expect(result.current.savedAt).toBe(SAVED);
    expect((result.current.ficha as unknown as { campo: { name: string } }).campo.name).toBe(
      'Vieja',
    );
    await waitFor(() => expect(apiMock).toHaveBeenCalled());
    expect(apiMock.mock.calls[0]?.[1]?.headers).toEqual({ 'If-None-Match': '"e1"' });
    release(fx('Vieja'));
  });

  it('304: conserva la copia, deja de estar "en caché" y actualiza savedAt', async () => {
    await guardarFicha(CAMPO, fx('A'), '"e1"', new Date(SAVED));
    apiMock.mockRejectedValueOnce(new ApiError(304, 'unknown_error', 'Not Modified'));
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() => expect(apiMock).toHaveBeenCalled());
    await waitFor(async () => expect((await leerFicha(CAMPO))?.savedAt).not.toBe(SAVED));
    await waitFor(() => expect(result.current.fromCache).toBe(false));
    expect(result.current.status).toBe('ready');
    expect(result.current.ficha).not.toBeNull();
    expect((await leerFicha(CAMPO))?.etag).toBe('"e1"');
  });

  it('200 con etag nuevo: reemplaza datos y etag', async () => {
    await guardarFicha(CAMPO, fx('Vieja'), '"e1"', new Date(SAVED));
    ok200(fx('Nueva'), '"e2"');
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() =>
      expect((result.current.ficha as unknown as { campo: { name: string } })?.campo.name).toBe(
        'Nueva',
      ),
    );
    expect(result.current.fromCache).toBe(false);
    await waitFor(async () => {
      const c = await leerFicha(CAMPO);
      expect(c?.etag).toBe('"e2"');
      expect((c?.data as { campo: { name: string } } | undefined)?.campo.name).toBe('Nueva');
    });
  });

  it('offline: queda la copia con fromCache y la fecha de guardado', async () => {
    await guardarFicha(CAMPO, fx('A'), '"e1"', new Date(SAVED));
    apiMock.mockRejectedValueOnce(new ApiError(0, 'network_error', 'sin red'));
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() => expect(apiMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.status).toBe('ready');
    expect(result.current.fromCache).toBe(true);
    expect(result.current.savedAt).toBe(SAVED);
    expect(await leerFicha(CAMPO)).not.toBeNull();
  });

  it('offline sin copia: error', async () => {
    apiMock.mockRejectedValueOnce(new ApiError(0, 'network_error', 'sin red'));
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it.each([403, 404])('%s al revalidar: borra la copia local y muestra el error', async (st) => {
    await guardarFicha(CAMPO, fx('A'), '"e1"', new Date(SAVED));
    apiMock.mockRejectedValueOnce(new ApiError(st, 'x', 'x'));
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.ficha).toBeNull();
    expect(result.current.error?.status).toBe(st);
    expect(await leerFicha(CAMPO)).toBeNull();
  });

  it('401: borra todo lo local (fichas y outbox)', async () => {
    await guardarFicha(CAMPO, fx('A'), '"e1"', new Date(SAVED));
    await getDb().outbox.add({
      id: 'x',
      campoId: CAMPO,
      fecha: '2026-01-01',
      mm: 1,
      pluviometroId: null,
      nota: null,
      createdAt: 1,
      status: 'pendiente',
      intentos: 0,
    });
    apiMock.mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'x'));
    const { result } = renderHook(() => useFicha(CAMPO));
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(await leerFicha(CAMPO)).toBeNull();
    expect(await getDb().outbox.count()).toBe(0);
  });

  it('clearOfflineData (logout) borra las fichas cacheadas', async () => {
    await guardarFicha(CAMPO, fx('A'), '"e1"');
    await guardarFicha('22222222-2222-4222-8222-222222222222', fx('B'), null);
    await clearOfflineData();
    expect(await getDb().fichas.count()).toBe(0);
  });
});
