import {
  del as blobDel,
  issueSignedToken as blobIssueSignedToken,
  presignUrl as blobPresignUrl,
  put as blobPut,
  type IssuedSignedToken,
  parseStoreIdFromDelegationToken,
} from '@vercel/blob';
import type { SignedUpload, SignedUrlOptions, Storage } from './index';

/**
 * Funciones del SDK de Vercel Blob que usa el driver (inyectables para tests).
 * Las credenciales las resuelve el SDK: OIDC (`VERCEL_OIDC_TOKEN` + `BLOB_STORE_ID`, lo que crea
 * Vercel al conectar el store) o `BLOB_READ_WRITE_TOKEN`.
 */
export interface BlobSdk {
  issueSignedToken: typeof blobIssueSignedToken;
  presignUrl: typeof blobPresignUrl;
  put: typeof blobPut;
  del: typeof blobDel;
}

export interface BlobStorageOptions {
  /** Tipos permitidos en subidas (techo del token; cada URL lo achica al tipo declarado). */
  allowedContentTypes: string[];
  /** Tamaño máximo de cualquier subida (techo del token; cada URL lo achica al tamaño declarado). */
  maximumSizeInBytes: number;
  /**
   * Token fijo del store (`BLOB_READ_WRITE_TOKEN`). Si está, se pasa explícito y gana sobre OIDC
   * (el SDK, sin token explícito, prueba OIDC primero cuando hay `BLOB_STORE_ID`). Sin token, OIDC.
   */
  token?: string;
  sdk?: Partial<BlobSdk>;
  now?: () => Date;
}

/** Vida del token de delegación que se cachea (las URLs firmadas duran mucho menos). */
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
/** Versión de la API de Blob que manda el SDK 2.x en sus PUT. */
const BLOB_API_VERSION = '13';

/**
 * Vercel Blob con store **privado**: nada es legible sin URL firmada.
 *
 * - Subida: el navegador hace `PUT` directo a Blob con una URL prefirmada (no pasa por la función,
 *   así no aplica el límite de 4,5 MB del cuerpo). La URL fija el pathname, el Content-Type
 *   declarado, el tamaño máximo (= el declarado), vence a los 10 minutos y no pisa archivos.
 * - Lectura: URL `GET` prefirmada que vence (10 minutos por defecto), como con R2.
 * - Borrado: `del()` desde el servidor.
 *
 * Firmar es HMAC local; solo `issueSignedToken` llama a la API de Blob, y se cachea.
 */
export function createBlobStorage(opts: BlobStorageOptions): Storage {
  const sdk: BlobSdk = {
    issueSignedToken: blobIssueSignedToken,
    presignUrl: blobPresignUrl,
    put: blobPut,
    del: blobDel,
    ...opts.sdk,
  };
  const now = opts.now ?? (() => new Date());
  const auth = opts.token ? { token: opts.token } : {};
  // Un token por operación: las URLs de lectura (GET) viajan al navegador y no deben llevar un
  // token con permiso de escritura. La firma de cada URL igual la ata a un pathname y operación.
  const cache: Record<'get' | 'put', { p: Promise<IssuedSignedToken> | null; until: number }> = {
    get: { p: null, until: 0 },
    put: { p: null, until: 0 },
  };

  /** Token de delegación de todo el store para `op`, válido al menos `minValidMs` más. */
  const token = (op: 'get' | 'put', minValidMs: number) => {
    const t = now().getTime();
    const slot = cache[op];
    if (!slot.p || slot.until - t < minValidMs) {
      const validUntil = t + TOKEN_TTL_MS;
      slot.until = validUntil;
      slot.p = sdk
        .issueSignedToken({
          pathname: '*',
          operations: [op],
          validUntil,
          // Los límites de subida solo se aceptan si las operaciones incluyen `put`.
          ...(op === 'put'
            ? {
                allowedContentTypes: opts.allowedContentTypes,
                maximumSizeInBytes: opts.maximumSizeInBytes,
              }
            : {}),
          ...auth,
        })
        .then((tk) => {
          slot.until = Math.min(slot.until, tk.validUntil);
          return tk;
        })
        .catch((err) => {
          slot.p = null;
          throw err;
        });
    }
    return slot.p;
  };

  const signUpload = async (
    key: string,
    o: { contentType: string; sizeBytes: number; expiresInSec?: number },
  ): Promise<SignedUpload> => {
    const ttlMs = (o.expiresInSec ?? 600) * 1000;
    const tk = await token('put', ttlMs + 60_000);
    const { presignedUrl } = await sdk.presignUrl(tk, {
      operation: 'put',
      pathname: key,
      access: 'private',
      validUntil: now().getTime() + ttlMs,
      allowedContentTypes: [o.contentType],
      maximumSizeInBytes: o.sizeBytes,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    const headers: Record<string, string> = {
      'Content-Type': o.contentType,
      'x-content-type': o.contentType,
      'x-vercel-blob-access': 'private',
      'x-api-version': BLOB_API_VERSION,
    };
    try {
      headers['x-vercel-blob-store-id'] = parseStoreIdFromDelegationToken(tk.delegationToken);
    } catch {
      // El store viaja igual dentro del token de la URL; el header es el que manda el SDK.
    }
    return { url: presignedUrl, headers };
  };

  return {
    async putObject(key, body, contentType) {
      await sdk.put(key, body, {
        access: 'private',
        contentType,
        addRandomSuffix: false,
        allowOverwrite: true,
        ...auth,
      });
    },
    async deleteObject(key) {
      await sdk.del(key, auth);
    },
    async getSignedUrl(key, o: SignedUrlOptions) {
      if (o.method === 'PUT') {
        if (o.contentType === undefined || o.sizeBytes === undefined) {
          throw new Error('El PUT firmado requiere contentType y sizeBytes');
        }
        return (
          await signUpload(key, {
            contentType: o.contentType,
            sizeBytes: o.sizeBytes,
            expiresInSec: o.expiresInSec,
          })
        ).url;
      }
      const ttlMs = (o.expiresInSec ?? 600) * 1000;
      const tk = await token('get', ttlMs + 60_000);
      const { presignedUrl } = await sdk.presignUrl(tk, {
        operation: 'get',
        pathname: key,
        access: 'private',
        validUntil: now().getTime() + ttlMs,
      });
      return presignedUrl;
    },
    signUpload,
  };
}
