import { PutObjectCommand } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config';
import { createR2Storage } from '../../src/modules/storage/r2';

function setup() {
  const send = vi.fn().mockResolvedValue({});
  const presign = vi.fn().mockResolvedValue('https://signed.example/url');
  const storage = createR2Storage({
    accountId: 'acc',
    accessKeyId: 'k',
    secretAccessKey: 's',
    bucket: 'bucket',
    client: { send } as never,
    presign: presign as never,
  });
  return { send, presign, storage };
}

describe('driver R2 (cliente mockeado)', () => {
  it('PUT firmado fija Content-Type y Content-Length y vence a los 10 minutos', async () => {
    const { presign, storage } = setup();
    const url = await storage.getSignedUrl('campos/c/campo_foto/a.jpg', {
      method: 'PUT',
      contentType: 'image/jpeg',
      sizeBytes: 1234,
    });
    expect(url).toBe('https://signed.example/url');
    const [, command, options] = presign.mock.calls[0]!;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'bucket',
      Key: 'campos/c/campo_foto/a.jpg',
      ContentType: 'image/jpeg',
      ContentLength: 1234,
    });
    expect(options.expiresIn).toBe(600);
    expect([...options.signableHeaders].sort()).toEqual(['content-length', 'content-type']);
  });

  it('respeta expiresInSec y exige contentType/sizeBytes en PUT', async () => {
    const { presign, storage } = setup();
    await storage.getSignedUrl('k', { method: 'GET', expiresInSec: 60 });
    expect(presign.mock.calls[0]![2].expiresIn).toBe(60);
    await expect(storage.getSignedUrl('k', { method: 'PUT' })).rejects.toThrow();
  });

  it('putObject y deleteObject usan el cliente', async () => {
    const { send, storage } = setup();
    await storage.putObject('k', Buffer.from('abc'), 'image/png');
    expect(send.mock.calls[0]![0].input).toMatchObject({
      Bucket: 'bucket',
      Key: 'k',
      ContentType: 'image/png',
      ContentLength: 3,
    });
    await storage.deleteObject('k');
    expect(send.mock.calls[1]![0].input).toMatchObject({ Bucket: 'bucket', Key: 'k' });
  });

  it('la config exige las variables R2 con STORAGE_DRIVER=r2', () => {
    const env = { DATABASE_URL: 'postgres://u:p@localhost:5432/x', STORAGE_DRIVER: 'r2' };
    expect(() => loadConfig(env)).toThrow(/R2_BUCKET/);
    const c = loadConfig({
      ...env,
      R2_ACCOUNT_ID: 'a',
      R2_ACCESS_KEY_ID: 'b',
      R2_SECRET_ACCESS_KEY: 'c',
      R2_BUCKET: 'd',
    });
    expect(c.R2_BUCKET).toBe('d');
  });
});

describe('driver R2/S3: endpoint configurable (MinIO local)', () => {
  const base = { accountId: 'acc', accessKeyId: 'k', secretAccessKey: 's', bucket: 'campos' };

  it('sin endpoint firma contra R2 (virtual-hosted, sin cambios)', async () => {
    const url = await createR2Storage(base).getSignedUrl('a/b.jpg', {
      method: 'PUT',
      contentType: 'image/jpeg',
      sizeBytes: 10,
    });
    expect(new URL(url).host).toBe('campos.acc.r2.cloudflarestorage.com');
  });

  it('con endpoint + forcePathStyle firma host/bucket/key contra MinIO', async () => {
    const url = await createR2Storage({
      ...base,
      endpoint: 'http://minio:9000',
      forcePathStyle: true,
    }).getSignedUrl('a/b.jpg', { method: 'PUT', contentType: 'image/jpeg', sizeBytes: 10 });
    const u = new URL(url);
    expect(u.origin).toBe('http://minio:9000');
    expect(u.pathname).toBe('/campos/a/b.jpg');
    expect(u.searchParams.get('X-Amz-Signature')).toBeTruthy();
  });

  it('publicEndpoint cambia solo el host de las URLs firmadas', async () => {
    const url = await createR2Storage({
      ...base,
      endpoint: 'http://minio:9000',
      publicEndpoint: 'http://localhost:9000',
      forcePathStyle: true,
    }).getSignedUrl('a/b.jpg', { method: 'GET' });
    expect(new URL(url).origin).toBe('http://localhost:9000');
  });

  it('la config acepta R2_ENDPOINT y R2_FORCE_PATH_STYLE (opcionales)', () => {
    const env = {
      DATABASE_URL: 'postgres://u:p@h/d',
      STORAGE_DRIVER: 'r2',
      R2_ACCOUNT_ID: 'a',
      R2_ACCESS_KEY_ID: 'b',
      R2_SECRET_ACCESS_KEY: 'c',
      R2_BUCKET: 'd',
    };
    const prod = loadConfig(env);
    expect(prod.R2_ENDPOINT).toBeUndefined();
    expect(prod.R2_FORCE_PATH_STYLE).toBeUndefined();
    const local = loadConfig({
      ...env,
      R2_ENDPOINT: 'http://minio:9000',
      R2_FORCE_PATH_STYLE: 'true',
    });
    expect(local.R2_ENDPOINT).toBe('http://minio:9000');
    expect(local.R2_FORCE_PATH_STYLE).toBe(true);
  });
});
