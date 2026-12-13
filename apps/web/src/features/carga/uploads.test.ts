import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { uploadFile } from './uploads';

const SIGN = {
  key: 'campos/c/analisis_pdf/k.pdf',
  uploadUrl: 'https://storage.test/put?sig=1',
  method: 'PUT',
  headers: { 'Content-Type': 'application/pdf', 'X-Test': '1' },
  expiresAt: '2026-12-13T00:00:00Z',
};

afterEach(() => vi.unstubAllGlobals());

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

describe('uploadFile', () => {
  it('firma, sube con los headers devueltos y devuelve la clave', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(200, SIGN))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const file = new Blob(['%PDF'], { type: 'application/pdf' });

    const key = await uploadFile({
      campoId: '11111111-1111-4111-8111-111111111111',
      kind: 'analisis_pdf',
      file,
    });

    expect(key).toBe(SIGN.key);
    const [signUrl, signInit] = fetchMock.mock.calls[0]!;
    expect(String(signUrl)).toContain('/uploads/sign');
    expect(JSON.parse(signInit.body)).toEqual({
      campoId: '11111111-1111-4111-8111-111111111111',
      kind: 'analisis_pdf',
      contentType: 'application/pdf',
      sizeBytes: file.size,
    });
    const [putUrl, putInit] = fetchMock.mock.calls[1]!;
    expect(putUrl).toBe(SIGN.uploadUrl);
    expect(putInit.method).toBe('PUT');
    expect(putInit.headers).toEqual(SIGN.headers);
    expect(putInit.body).toBe(file);
    expect(putInit.credentials).toBeUndefined();
  });

  it('un PUT fallido tira upload_failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json(200, SIGN))
        .mockResolvedValueOnce(new Response('no', { status: 403 })),
    );
    await expect(
      uploadFile({
        campoId: 'c',
        kind: 'analisis_pdf',
        file: new Blob(['x'], { type: 'application/pdf' }),
      }),
    ).rejects.toMatchObject({ code: 'upload_failed', status: 403 });
  });

  it('error de red en el PUT → network_error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(json(200, SIGN)).mockRejectedValueOnce(new TypeError('x')),
    );
    const err = await uploadFile({
      campoId: 'c',
      kind: 'analisis_pdf',
      file: new Blob(['x'], { type: 'application/pdf' }),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('network_error');
  });
});
