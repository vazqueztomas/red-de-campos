import { AppError } from '../../http/errors';

export interface SignedUrlOptions {
  method: 'GET' | 'PUT';
  /** Por defecto 600 (10 minutos). */
  expiresInSec?: number;
  /** PUT: Content-Type fijo con el que se firma. */
  contentType?: string;
  /** PUT: tamaño exacto declarado (Content-Length). */
  sizeBytes?: number;
}

export interface Storage {
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getSignedUrl(key: string, opts: SignedUrlOptions): Promise<string>;
  deleteObject(key: string): Promise<void>;
}

/** Las claves son `campos/<campoId>/<kind>/<uuid>.<ext>`. */
export function assertKeyBelongsToCampo(key: string, campoId: string): void {
  const ok =
    key.startsWith(`campos/${campoId}/`) &&
    !key.includes('..') &&
    !key.includes('\\') &&
    !key.includes('//');
  if (!ok) throw new AppError('invalid_key', 400, 'La clave del archivo no pertenece al campo');
}
