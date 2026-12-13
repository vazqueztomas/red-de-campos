import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { getDb } from './db';
import { clearOfflineData } from './index';
import {
  descartar,
  enqueueLluvia,
  flushOutbox,
  isAuthBlocked,
  listOutbox,
  resolverReemplazar,
  setAuthBlocked,
} from './outbox';

const apiMock = vi.fn();
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: (...a: unknown[]) => apiMock(...a) };
});

const CAMPO = '11111111-1111-4111-8111-111111111111';
const ID1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ID2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function lluvia(id: string, fecha: string, mm: number) {
  return { campoId: CAMPO, lluviaId: id, fecha, mm };
}
const saved = (id: string, fecha: string, mm: number) => ({
  id,
  fecha,
  mm,
  pluviometroId: null,
});

beforeEach(async () => {
  apiMock.mockReset();
  await clearOfflineData();
});

describe('outbox', () => {
  it('encola con el mismo UUID y conserva el orden', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 5));
    await enqueueLluvia(lluvia(ID2, '2026-01-02', 6));
    const items = await listOutbox();
    expect(items.map((i) => i.id)).toEqual([ID1, ID2]);
    expect(items.every((i) => i.status === 'pendiente')).toBe(true);
  });

  it('flush envía en orden con PUT al id del cliente y vacía la outbox', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 5));
    await enqueueLluvia(lluvia(ID2, '2026-01-02', 6));
    apiMock.mockImplementation(async (path: string) => {
      const id = path.split('/').pop() as string;
      return saved(id, '2026-01-01', 5);
    });
    const res = await flushOutbox();
    expect(res.enviados).toBe(2);
    expect(apiMock.mock.calls.map((c) => c[0])).toEqual([
      `/campos/${CAMPO}/lluvias/${ID1}`,
      `/campos/${CAMPO}/lluvias/${ID2}`,
    ]);
    expect(apiMock.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT' });
    expect(await listOutbox()).toEqual([]);
  });

  it('un doble flush forzado envía una sola vez', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 12));
    let release: () => void = () => {};
    apiMock.mockImplementation(
      () =>
        new Promise((r) => {
          release = () => r(saved(ID1, '2026-01-01', 12));
        }),
    );
    const a = flushOutbox();
    const b = flushOutbox();
    await vi.waitFor(() => expect(apiMock).toHaveBeenCalled());
    release();
    await Promise.all([a, b]);
    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(await listOutbox()).toEqual([]);
  });

  it('con otra pestaña enviando (lock tomado) no envía', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 12));
    const locks = {
      request: vi.fn(async (_n: string, _o: unknown, cb: (l: unknown) => unknown) => cb(null)),
    };
    vi.stubGlobal('navigator', { locks });
    try {
      const res = await flushOutbox();
      expect(res.frenado).toBe('bloqueado');
      expect(apiMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('red caída o 5xx: frena, conserva todo y reintenta luego', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 5));
    await enqueueLluvia(lluvia(ID2, '2026-01-02', 6));
    apiMock.mockRejectedValueOnce(new ApiError(0, 'network_error', 'x'));
    expect((await flushOutbox()).frenado).toBe('red');
    expect(apiMock).toHaveBeenCalledTimes(1);
    apiMock.mockRejectedValueOnce(new ApiError(503, 'unavailable', 'x'));
    expect((await flushOutbox()).frenado).toBe('red');
    expect((await listOutbox()).map((i) => i.status)).toEqual(['pendiente', 'pendiente']);
    apiMock.mockImplementation(async (p: string) => saved(p.split('/').pop() as string, 'f', 1));
    expect((await flushOutbox()).enviados).toBe(2);
  });

  it('409 duplicada: pasa a conflicto; reemplazar reenvía con el id de la existente', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 7));
    apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (opts?.method === 'PUT') {
        if (path.endsWith(ID1)) throw new ApiError(409, 'lluvia_duplicada_fecha', 'dup');
        return saved(ID3, '2026-01-01', 7);
      }
      return { lluvias: [saved(ID3, '2026-01-01', 12)] };
    });
    const r1 = await flushOutbox();
    expect(r1.conflictos).toBe(1);
    const [c] = await listOutbox();
    expect(c).toMatchObject({ status: 'conflicto', existente: { id: ID3, mm: 12 } });

    // En conflicto no se reenvía solo.
    apiMock.mockClear();
    await flushOutbox();
    expect(apiMock).not.toHaveBeenCalled();

    expect(await resolverReemplazar(ID1)).toBe(true);
    await flushOutbox();
    expect(apiMock).toHaveBeenCalledWith(
      `/campos/${CAMPO}/lluvias/${ID3}`,
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(await listOutbox()).toEqual([]);
  });

  it('conflicto se puede descartar', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 7));
    apiMock.mockRejectedValue(new ApiError(409, 'lluvia_duplicada_fecha', 'dup'));
    await flushOutbox();
    await descartar(ID1);
    expect(await listOutbox()).toEqual([]);
  });

  it('4xx de validación: queda en error con motivo y no frena a los demás', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 5));
    await enqueueLluvia(lluvia(ID2, '2026-01-02', 6));
    apiMock.mockImplementation(async (path: string) => {
      if (path.endsWith(ID1)) throw new ApiError(400, 'validation_error', 'mm inválido');
      return saved(ID2, '2026-01-02', 6);
    });
    const r = await flushOutbox();
    expect(r).toMatchObject({ errores: 1, enviados: 1 });
    const [e] = await listOutbox();
    expect(e).toMatchObject({ id: ID1, status: 'error', errorCode: 'validation_error' });
  });

  it('401 frena el flush hasta volver a iniciar sesión', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 5));
    await enqueueLluvia(lluvia(ID2, '2026-01-02', 6));
    apiMock.mockRejectedValue(new ApiError(401, 'unauthorized', 'x'));
    expect((await flushOutbox()).frenado).toBe('auth');
    expect(isAuthBlocked()).toBe(true);
    expect(apiMock).toHaveBeenCalledTimes(1);
    apiMock.mockClear();
    expect((await flushOutbox()).frenado).toBe('auth');
    expect(apiMock).not.toHaveBeenCalled();
    setAuthBlocked(false);
    apiMock.mockImplementation(async (p: string) => saved(p.split('/').pop() as string, 'f', 1));
    expect((await flushOutbox()).enviados).toBe(2);
  });

  it('clearOfflineData borra la outbox y levanta el freno de auth', async () => {
    await enqueueLluvia(lluvia(ID1, '2026-01-01', 5));
    setAuthBlocked(true);
    await clearOfflineData();
    expect(await getDb().outbox.count()).toBe(0);
    expect(isAuthBlocked()).toBe(false);
  });
});
