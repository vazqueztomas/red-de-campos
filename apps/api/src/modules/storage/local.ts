import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { SignedUrlOptions, Storage } from './index';

export interface LocalStorageOptions {
  dir: string;
  /** Origen público de la API, p. ej. http://localhost:3001 */
  apiOrigin: string;
  secret: string;
  now?: () => Date;
}

/** Datos del PUT que quedan firmados (tamaño declarado y Content-Type). */
export interface SignedExtra {
  sizeBytes?: number;
  contentType?: string;
}

export interface LocalStorage extends Storage {
  /** Ruta absoluta en disco para una clave (protegida contra path traversal). */
  pathFor(key: string): string;
  /** Verifica `method`, `exp` (epoch seconds) y `sig` de una URL firmada por este driver. */
  verifySignature(
    key: string,
    method: 'GET' | 'PUT',
    exp: number,
    sig: string,
    extra?: SignedExtra,
  ): boolean;
}

export function createLocalStorage(opts: LocalStorageOptions): LocalStorage {
  const root = resolve(opts.dir);
  const now = opts.now ?? (() => new Date());

  const sign = (key: string, method: string, exp: number, extra: SignedExtra = {}) => {
    let payload = `${method}\n${key}\n${exp}`;
    if (extra.sizeBytes !== undefined) payload += `\nsize=${extra.sizeBytes}`;
    if (extra.contentType !== undefined) payload += `\nct=${extra.contentType}`;
    return createHmac('sha256', opts.secret).update(payload).digest('hex');
  };

  const pathFor = (key: string) => {
    const p = resolve(join(root, key));
    if (!p.startsWith(root + sep)) throw new Error('Clave inválida');
    return p;
  };

  return {
    pathFor,
    async putObject(key, body) {
      const p = pathFor(key);
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, body);
    },
    async deleteObject(key) {
      await rm(pathFor(key), { force: true });
    },
    async getSignedUrl(key, o: SignedUrlOptions) {
      const exp = Math.floor(now().getTime() / 1000) + (o.expiresInSec ?? 600);
      const extra: SignedExtra =
        o.method === 'PUT' ? { sizeBytes: o.sizeBytes, contentType: o.contentType } : {};
      const sig = sign(key, o.method, exp, extra);
      const q = new URLSearchParams({ exp: String(exp), sig });
      if (extra.sizeBytes !== undefined) q.set('size', String(extra.sizeBytes));
      if (extra.contentType !== undefined) q.set('ct', extra.contentType);
      return `${opts.apiOrigin}/v1/uploads/local/${key}?${q.toString()}`;
    },
    verifySignature(key, method, exp, sig, extra) {
      if (exp * 1000 < now().getTime()) return false;
      const expected = Buffer.from(sign(key, method, exp, extra));
      const got = Buffer.from(sig);
      return expected.length === got.length && timingSafeEqual(expected, got);
    },
  };
}
