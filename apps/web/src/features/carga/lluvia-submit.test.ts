import { afterEach, describe, expect, it, vi } from 'vitest';
import { submitLluvia } from './lluvia-submit';

const C = '11111111-1111-4111-8111-111111111111';
const L = '44444444-4444-4444-8444-444444444444';
const EXISTENTE = '55555555-5555-4555-8555-555555555555';

afterEach(() => vi.unstubAllGlobals());

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const dup = () =>
  json(409, { error: { code: 'lluvia_duplicada_fecha', message: 'Ya hay una lluvia' } });

describe('submitLluvia', () => {
  it('PUT idempotente al id generado por el cliente', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(json(200, { id: L, fecha: '2026-03-05', mm: 12, pluviometroId: null }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await submitLluvia({ campoId: C, lluviaId: L, fecha: '2026-03-05', mm: 12 });

    expect(res).toMatchObject({ ok: true, lluvia: { id: L, mm: 12 } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain(`/campos/${C}/lluvias/${L}`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ fecha: '2026-03-05', mm: 12, pluviometroId: null });
  });

  it('409 lluvia_duplicada_fecha → busca la existente de esa fecha', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(dup())
      .mockResolvedValueOnce(
        json(200, {
          lluvias: [{ id: EXISTENTE, fecha: '2026-03-05', mm: 10, pluviometroId: null }],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const res = await submitLluvia({ campoId: C, lluviaId: L, fecha: '2026-03-05', mm: 5 });

    expect(res).toMatchObject({
      ok: false,
      kind: 'duplicada',
      existente: { id: EXISTENTE, mm: 10 },
    });
    const [url] = fetchMock.mock.calls[1]!;
    expect(String(url)).toContain('desde=2026-03-05');
    expect(String(url)).toContain('pluviometro=campo');
  });

  it('409 sin poder leer la existente → existente null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(dup()).mockRejectedValueOnce(new TypeError('x')),
    );
    const res = await submitLluvia({ campoId: C, lluviaId: L, fecha: '2026-03-05', mm: 5 });
    expect(res).toMatchObject({ ok: false, kind: 'duplicada', existente: null });
  });

  it('sin red → kind network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const res = await submitLluvia({ campoId: C, lluviaId: L, fecha: '2026-03-05', mm: 5 });
    expect(res).toMatchObject({ ok: false, kind: 'network' });
  });

  it('otro error de la API → kind error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json(400, { error: { code: 'validation_error', message: 'mal' } })),
    );
    const res = await submitLluvia({ campoId: C, lluviaId: L, fecha: '2026-03-05', mm: 5 });
    expect(res).toMatchObject({ ok: false, kind: 'error', error: { code: 'validation_error' } });
  });
});
