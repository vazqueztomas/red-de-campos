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
  /**
   * Endpoint S3 alternativo (solo local: MinIO). Sin esto se usa el de R2 (`<accountId>.r2.cloudflarestorage.com`).
   */
  endpoint?: string;
  /**
   * Endpoint con el que se firman las URLs que usa el navegador, si difiere de `endpoint`
   * (en Docker: `http://minio:9000` adentro y `http://localhost:9000` para el navegador).
   */
  publicEndpoint?: string;
  /** Path-style (`host/bucket/key`); MinIO lo necesita. R2 real no. */
  forcePathStyle?: boolean;
  /** Inyectables para tests (cliente y presigner mockeados). */
  client?: Pick<S3Client, 'send'>;
  presign?: (
    client: never,
    command: never,
    options: { expiresIn: number; signableHeaders?: Set<string> },
  ) => Promise<string>;
}

export function createR2Storage(opts: R2StorageOptions): Storage {
  const makeClient = (endpoint: string) =>
    new S3Client({
      region: 'auto',
      endpoint,
      ...(opts.forcePathStyle ? { forcePathStyle: true } : {}),
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
    });
  const endpoint = opts.endpoint ?? `https://${opts.accountId}.r2.cloudflarestorage.com`;
  const client = opts.client ?? makeClient(endpoint);
  // Las URLs firmadas se calculan sin red: el host firmado es el que verá el navegador.
  const signClient =
    opts.client ?? (opts.publicEndpoint ? makeClient(opts.publicEndpoint) : client);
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
        return presign(signClient, new GetObjectCommand({ Bucket: opts.bucket, Key: key }), {
          expiresIn,
        });
      }
      if (o.contentType === undefined || o.sizeBytes === undefined) {
        throw new Error('El PUT firmado requiere contentType y sizeBytes');
      }
      // Content-Type y Content-Length quedan firmados: R2 rechaza otro tipo o un tamaño distinto.
      return presign(
        signClient,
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
