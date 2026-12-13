import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl as awsGetSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { SignedUrlOptions, Storage } from './index';

export interface R2StorageOptions {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Inyectables para tests (cliente y presigner mockeados). */
  client?: Pick<S3Client, 'send'>;
  presign?: (
    client: never,
    command: never,
    options: { expiresIn: number; signableHeaders?: Set<string> },
  ) => Promise<string>;
}

export function createR2Storage(opts: R2StorageOptions): Storage {
  const client =
    opts.client ??
    new S3Client({
      region: 'auto',
      endpoint: `https://${opts.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
    });
  const presign = (opts.presign ?? awsGetSignedUrl) as unknown as (
    c: unknown,
    cmd: unknown,
    o: { expiresIn: number; signableHeaders?: Set<string> },
  ) => Promise<string>;

  return {
    async putObject(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: opts.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          ContentLength: body.length,
        }),
      );
    },
    async deleteObject(key) {
      await client.send(new DeleteObjectCommand({ Bucket: opts.bucket, Key: key }));
    },
    async getSignedUrl(key, o: SignedUrlOptions) {
      const expiresIn = o.expiresInSec ?? 600;
      if (o.method === 'GET') {
        return presign(client, new GetObjectCommand({ Bucket: opts.bucket, Key: key }), {
          expiresIn,
        });
      }
      if (o.contentType === undefined || o.sizeBytes === undefined) {
        throw new Error('El PUT firmado requiere contentType y sizeBytes');
      }
      // Content-Type y Content-Length quedan firmados: R2 rechaza otro tipo o un tamaño distinto.
      return presign(
        client,
        new PutObjectCommand({
          Bucket: opts.bucket,
          Key: key,
          ContentType: o.contentType,
          ContentLength: o.sizeBytes,
        }),
        { expiresIn, signableHeaders: new Set(['content-type', 'content-length']) },
      );
    },
  };
}
