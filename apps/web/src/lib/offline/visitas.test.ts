// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';
import { enqueueVisita, flushVisitas, listVisitasPendientes } from './visitas';

const apiMock = vi.fn();
const uploadMock = vi.fn();
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (...a: unknown[]) => apiMock(...a) };
});
vi.mock('@/features/carga/uploads', () => ({
  uploadFile: (...a: unknown[]) => uploadMock(...a),
}));

const CAMPO = '11111111-1111-4111-8111-111111111111';
const nueva = (id: string, fotos = 2) =>
  enqueueVisita({
    id,
    campoId: CAMPO,
    loteId: null,
    visitadaAt: '2026-12-01T13:30:00.000Z',
    nota: 'Lote húmedo',
    ubicacion: { lat: -33.9, lng: -60.5 },
    precisionM: 10,
    fotos: Array.from({ length: fotos }, () => new Blob(['x'], { type: 'image/jpeg' })),
  });

beforeEach(async () => {
  apiMock.mockReset();
  uploadMock.mockReset();
  let n = 0;
  uploadMock.mockImplementation(async () => `campos/${CAMPO}/visita_foto/f${++n}.jpg`);
  apiMock.mockResolvedValue({});
  await clearOfflineData();
});

describe('flushVisitas', () => {
  it('sube las fotos, hace el PUT con las claves y vacía la cola', async () => {
    await nueva('v1');
    const r = await flushVisitas();
    expect(r).toMatchObject({ enviadas: 1, errores: 0, frenado: null });
    expect(uploadMock).toHaveBeenCalledTimes(2);
    const [path, opts] = apiMock.mock.calls[0]!;
    expect(path).toBe(`/campos/${CAMPO}/visitas/v1`);
    expect(opts.method).toBe('PUT');
    expect(opts.body.fotoKeys).toHaveLength(2);
    expect(opts.body.visitadaAt).toBe('2026-12-01T13:30:00.000Z');
    expect(await listVisitasPendientes()).toHaveLength(0);
  });

  it('sin red conserva la visita y, al reintentar, no vuelve a subir las fotos ya subidas', async () => {
    await nueva('v2');
    apiMock.mockRejectedValueOnce(new ApiError(0, 'network_error', 'sin red'));
    const r1 = await flushVisitas();
    expect(r1.frenado).toBe('red');
    const [pend] = await listVisitasPendientes();
    expect(pend!.fotos.every((f) => f.key)).toBe(true);
    expect(pend!.intentos).toBe(1);

    const r2 = await flushVisitas();
    expect(r2.enviadas).toBe(1);
    expect(uploadMock).toHaveBeenCalledTimes(2);
  });

  it('retoma a mitad de las fotos si se corta una subida', async () => {
    await nueva('v3');
    uploadMock.mockReset();
    uploadMock
      .mockResolvedValueOnce(`campos/${CAMPO}/visita_foto/a.jpg`)
      .mockRejectedValueOnce(new ApiError(0, 'network_error', 'sin red'))
      .mockResolvedValueOnce(`campos/${CAMPO}/visita_foto/b.jpg`);
    expect((await flushVisitas()).frenado).toBe('red');
    expect(apiMock).not.toHaveBeenCalled();
    expect((await flushVisitas()).enviadas).toBe(1);
    expect(uploadMock).toHaveBeenCalledTimes(3);
    expect(apiMock.mock.calls[0]![1].body.fotoKeys).toEqual([
      `campos/${CAMPO}/visita_foto/a.jpg`,
      `campos/${CAMPO}/visita_foto/b.jpg`,
    ]);
  });

  it('un 4xx la deja en error sin frenar a las demás', async () => {
    await nueva('v4', 0);
    await nueva('v5', 0);
    apiMock.mockRejectedValueOnce(new ApiError(403, 'forbidden', 'No podés'));
    const r = await flushVisitas();
    expect(r).toMatchObject({ enviadas: 1, errores: 1 });
    const [resto] = await listVisitasPendientes();
    expect(resto).toMatchObject({ id: 'v4', status: 'error', errorCode: 'forbidden' });
  });

  it('un 401 frena el envío hasta volver a iniciar sesión', async () => {
    await nueva('v6', 0);
    apiMock.mockRejectedValueOnce(new ApiError(401, 'unauthorized', 'x'));
    expect((await flushVisitas()).frenado).toBe('auth');
    expect((await flushVisitas()).frenado).toBe('auth');
    expect(await listVisitasPendientes()).toHaveLength(1);
  });
});
