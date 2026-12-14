import { presignUrl } from '@vercel/blob';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config';
import { createBlobStorage } from '../../src/modules/storage/blob';
import { createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, resetDb } from '../helpers';

const NOW = new Date('2026-12-13T12:00:00Z');
// delegationToken con payload legible (base64url de JSON), como el que devuelve la API de Blob.
const payload = (validUntil: number) =>
  Buffer.from(
    JSON.stringify({ storeId: 'store_abc', pathname: '*', operations: ['get', 'put'], validUntil }),
  ).toString('base64url');

function setup(now = () => NOW) {
  const issueSignedToken = vi.fn(async (o: { validUntil?: number }) => ({
    delegationToken: `${payload(o.validUntil!)}.sig`,
    clientSigningToken: 'secret-signing-token',
    validUntil: o.validUntil!,
  }));
  const presign = vi.fn(async (_t: unknown, o: { operation: string; pathname: string }) => ({
    presignedUrl: `https://blob.example/${o.operation}/${o.pathname}`,
  }));
  const put = vi.fn().mockResolvedValue({});
  const del = vi.fn().mockResolvedValue(undefined);
  const storage = createBlobStorage({
    allowedContentTypes: ['image/jpeg', 'application/pdf'],
    maximumSizeInBytes: 20 * 1024 * 1024,
    sdk: { issueSignedToken, presignUrl: presign as never, put: put as never, del },
    now,
  });
  return { storage, issueSignedToken, presign, put, del };
}

describe('driver Vercel Blob (SDK mockeado)', () => {
  it('signUpload: PUT privado al pathname exacto, tipo y tamaño declarados, 10 min, sin pisar', async () => {
    const { storage, presign, issueSignedToken } = setup();
    const up = await storage.signUpload!('campos/c/campo_foto/a.jpg', {
      contentType: 'image/jpeg',
      sizeBytes: 1234,
      expiresInSec: 600,
    });
    expect(up.url).toBe('https://blob.example/put/campos/c/campo_foto/a.jpg');
    expect(presign.mock.calls[0]![1]).toEqual({
      operation: 'put',
      pathname: 'campos/c/campo_foto/a.jpg',
      access: 'private',
      validUntil: NOW.getTime() + 600_000,
      allowedContentTypes: ['image/jpeg'],
      maximumSizeInBytes: 1234,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    expect(up.headers).toMatchObject({
      'Content-Type': 'image/jpeg',
      'x-content-type': 'image/jpeg',
      'x-vercel-blob-access': 'private',
      'x-api-version': '13',
      'x-vercel-blob-store-id': expect.stringContaining('abc'),
    });
    // El token cubre todo el store pero con el techo de tipos/tamaño de la app.
    expect(issueSignedToken.mock.calls[0]![0]).toMatchObject({
      pathname: '*',
      operations: ['put'],
      allowedContentTypes: ['image/jpeg', 'application/pdf'],
      maximumSizeInBytes: 20 * 1024 * 1024,
    });
  });

  it('GET firmado privado que vence según expiresInSec', async () => {
    const { storage, presign } = setup();
    const url = await storage.getSignedUrl('campos/c/analisis_pdf/x.pdf', {
      method: 'GET',
      expiresInSec: 60,
    });
    expect(url).toBe('https://blob.example/get/campos/c/analisis_pdf/x.pdf');
    expect(presign.mock.calls[0]![1]).toEqual({
      operation: 'get',
      pathname: 'campos/c/analisis_pdf/x.pdf',
      access: 'private',
      validUntil: NOW.getTime() + 60_000,
    });
  });

  it('las URLs de lectura se firman con un token solo de lectura', async () => {
    const { storage, issueSignedToken } = setup();
    await storage.getSignedUrl('k1', { method: 'GET' });
    expect(issueSignedToken.mock.calls[0]![0]).toMatchObject({ operations: ['get'] });
  });

  it('el token de lectura no lleva restricciones de subida (el SDK las rechaza sin put)', async () => {
    const { storage, issueSignedToken } = setup();
    await storage.getSignedUrl('k1', { method: 'GET' });
    const arg = issueSignedToken.mock.calls[0]![0] as Record<string, unknown>;
    expect(arg).not.toHaveProperty('allowedContentTypes');
    expect(arg).not.toHaveProperty('maximumSizeInBytes');
  });

  it('el token de subida conserva tipos permitidos y tamaño máximo', async () => {
    const { storage, issueSignedToken } = setup();
    await storage.getSignedUrl('k1', {
      method: 'PUT',
      contentType: 'image/png',
      sizeBytes: 10,
    });
    expect(issueSignedToken.mock.calls[0]![0]).toMatchObject({
      operations: ['put'],
      allowedContentTypes: expect.any(Array),
      maximumSizeInBytes: expect.any(Number),
    });
  });

  it('cachea el token y pide otro cuando no le alcanza la vida', async () => {
    let t = NOW.getTime();
    const { storage, issueSignedToken } = setup(() => new Date(t));
    await storage.getSignedUrl('k1', { method: 'GET' });
    await storage.getSignedUrl('k2', { method: 'GET' });
    expect(issueSignedToken).toHaveBeenCalledTimes(1);
    t += 115 * 60 * 1000; // quedan 5 min de token: no alcanza para una URL de 10
    await storage.getSignedUrl('k3', { method: 'GET' });
    expect(issueSignedToken).toHaveBeenCalledTimes(2);
  });

  it('si falla pedir el token, el siguiente intento vuelve a pedirlo', async () => {
    const { storage, issueSignedToken } = setup();
    issueSignedToken.mockRejectedValueOnce(new Error('boom'));
    await expect(storage.getSignedUrl('k', { method: 'GET' })).rejects.toThrow('boom');
    await expect(storage.getSignedUrl('k', { method: 'GET' })).resolves.toContain('/get/k');
  });

  it('PUT por getSignedUrl exige contentType y sizeBytes', async () => {
    const { storage } = setup();
    await expect(storage.getSignedUrl('k', { method: 'PUT' })).rejects.toThrow();
  });

  it('putObject (privado, sin sufijo) y deleteObject', async () => {
    const { storage, put, del } = setup();
    const body = Buffer.from('abc');
    await storage.putObject('campos/c/campo_foto/a.png', body, 'image/png');
    expect(put).toHaveBeenCalledWith('campos/c/campo_foto/a.png', body, {
      access: 'private',
      contentType: 'image/png',
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    await storage.deleteObject('campos/c/campo_foto/a.png');
    expect(del).toHaveBeenCalledWith('campos/c/campo_foto/a.png', {});
  });

  it('con BLOB_READ_WRITE_TOKEN lo pasa explícito (gana sobre OIDC) en token, put y del', async () => {
    const issueSignedToken = vi.fn(async (o: { validUntil?: number }) => ({
      delegationToken: `${payload(o.validUntil!)}.sig`,
      clientSigningToken: 's',
      validUntil: o.validUntil!,
    }));
    const put = vi.fn().mockResolvedValue({});
    const del = vi.fn().mockResolvedValue(undefined);
    const s = createBlobStorage({
      allowedContentTypes: ['image/jpeg'],
      maximumSizeInBytes: 1000,
      token: 'vercel_blob_rw_store_secret',
      sdk: { issueSignedToken, put: put as never, del },
    });
    await s.getSignedUrl('k', { method: 'GET' });
    await s.putObject('k', Buffer.from('a'), 'image/jpeg');
    await s.deleteObject('k');
    expect(issueSignedToken.mock.calls[0]![0]).toMatchObject({
      token: 'vercel_blob_rw_store_secret',
    });
    expect(put.mock.calls[0]![2]).toMatchObject({ token: 'vercel_blob_rw_store_secret' });
    expect(del).toHaveBeenCalledWith('k', { token: 'vercel_blob_rw_store_secret' });
  });

  it('con el SDK real, la URL prefirmada es de Blob y lleva pathname y vencimiento', async () => {
    const real = createBlobStorage({
      allowedContentTypes: ['image/jpeg'],
      maximumSizeInBytes: 1000,
      sdk: {
        issueSignedToken: async (o) => ({
          delegationToken: `${payload(o!.validUntil!)}.sig`,
          clientSigningToken: 'secret-signing-token',
          validUntil: o!.validUntil!,
        }),
        presignUrl,
      },
    });
    const up = await real.signUpload!('campos/c/campo_foto/a.jpg', {
      contentType: 'image/jpeg',
      sizeBytes: 10,
    });
    const u = new URL(up.url);
    expect(u.hostname).toMatch(/vercel/);
    expect(u.searchParams.get('pathname')).toBe('campos/c/campo_foto/a.jpg');
    expect(up.url).not.toContain('secret-signing-token');
  });
});

describe('config de STORAGE_DRIVER=blob', () => {
  const db = { DATABASE_URL: 'postgres://u:p@localhost:5432/x' };
  it('exige BLOB_STORE_ID o BLOB_READ_WRITE_TOKEN', () => {
    expect(() => loadConfig({ ...db, STORAGE_DRIVER: 'blob' })).toThrow(/BLOB_STORE_ID/);
    expect(loadConfig({ ...db, STORAGE_DRIVER: 'blob', BLOB_STORE_ID: 'store_x' })).toMatchObject({
      STORAGE_DRIVER: 'blob',
    });
    expect(
      loadConfig({ ...db, STORAGE_DRIVER: 'blob', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_x_y' }),
    ).toMatchObject({ STORAGE_DRIVER: 'blob' });
  });
});

describe('POST /v1/uploads/sign con un driver que firma con headers propios', () => {
  let app: Awaited<ReturnType<typeof buildTestApp>>;
  const signUpload = vi.fn(async (key: string) => ({
    url: `https://blob.example/put/${key}`,
    headers: { 'Content-Type': 'image/jpeg', 'x-vercel-blob-access': 'private' },
  }));

  beforeAll(async () => {
    app = await buildTestApp({
      deps: {
        storage: {
          putObject: vi.fn(),
          deleteObject: vi.fn(),
          getSignedUrl: vi.fn(async () => 'https://unused.example'),
          signUpload,
        },
      },
    });
    await resetDb(app.db);
    await ensureGeo(app);
  });
  afterAll(async () => {
    await app.close();
  });

  it('devuelve la URL y los headers del driver', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const res = await inject(app, {
      method: 'POST',
      url: '/v1/uploads/sign',
      payload: { campoId: campo.id, kind: 'campo_foto', contentType: 'image/jpeg', sizeBytes: 99 },
      cookie: await loginAs(app, owner),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.uploadUrl).toBe(`https://blob.example/put/${body.key}`);
    expect(body.headers).toEqual({
      'Content-Type': 'image/jpeg',
      'x-vercel-blob-access': 'private',
    });
    expect(signUpload).toHaveBeenCalledWith(body.key, {
      expiresInSec: 600,
      contentType: 'image/jpeg',
      sizeBytes: 99,
    });
  });
});
