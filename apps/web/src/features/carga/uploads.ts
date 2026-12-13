import {
  type SignUploadInput,
  SignUploadResponse,
  UPLOAD_RULES,
  type UploadKind,
} from '@campos/shared/uploads';
import { ApiError, api } from '@/lib/api';

/**
 * Subida por URL firmada: `POST /uploads/sign` y luego `PUT` al `uploadUrl` con los headers
 * devueltos (sin cookies: el destino es el storage). Devuelve la `key` para guardar en la API.
 */
export async function uploadFile(opts: {
  campoId: string;
  kind: UploadKind;
  file: Blob;
  contentType?: string;
}): Promise<string> {
  const contentType = opts.contentType ?? opts.file.type;
  const sign: SignUploadInput = {
    campoId: opts.campoId,
    kind: opts.kind,
    contentType,
    sizeBytes: opts.file.size,
  };
  const signed = await api('/uploads/sign', {
    method: 'POST',
    body: sign,
    schema: SignUploadResponse,
  });

  let res: Response;
  try {
    res = await fetch(signed.uploadUrl, {
      method: signed.method,
      headers: signed.headers,
      body: opts.file,
    });
  } catch {
    throw new ApiError(0, 'network_error', 'No se pudo conectar con el servidor');
  }
  if (!res.ok) throw new ApiError(res.status, 'upload_failed', 'No se pudo subir el archivo');
  return signed.key;
}

export const PDF_MAX_BYTES = UPLOAD_RULES.analisis_pdf.maxBytes;
