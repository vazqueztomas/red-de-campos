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

export interface LocalStorage extends Storage {
  /** Ruta absoluta en disco para una clave (protegida contra path traversal). */
  pathFor(key: string): string;
  /** Verifica `method`, `exp` (epoch seconds) y `sig` de una URL firmada por este driver. */
  verifySignature(key: string, method: 'GET' | 'PUT', exp: number, sig: string): boolean;
}

export function createLocalStorage(opts: LocalStorageOptions): LocalStorage {
  const root = resolve(opts.dir);
  const now = opts.now ?? (() => new Date());

  const sign = (key: string, method: string, exp: number) =>
    createHmac('sha256', opts.secret).update(`${method}\n${key}\n${exp}`).digest('hex');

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
      const sig = sign(key, o.method, exp);
      return `${opts.apiOrigin}/v1/uploads/local/${key}?exp=${exp}&sig=${sig}`;
    },
    verifySignature(key, method, exp, sig) {
      if (exp * 1000 < now().getTime()) return false;
      const expected = Buffer.from(sign(key, method, exp));
      const got = Buffer.from(sig);
      return expected.length === got.length && timingSafeEqual(expected, got);
    },
  };
}
