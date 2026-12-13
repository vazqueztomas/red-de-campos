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
