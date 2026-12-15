import { z } from 'zod';
import { UuidSchema } from './ids';

export const UPLOAD_KINDS = ['campo_foto', 'novedad_foto', 'visita_foto', 'analisis_pdf'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const PDF_MAX_BYTES = 20 * 1024 * 1024;

/** Tipos permitidos y extensión de la clave. */
export const UPLOAD_CONTENT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
} as const;

/** Tipos y tamaño máximo por kind. */
export const UPLOAD_RULES: Record<
  UploadKind,
  { contentTypes: readonly (keyof typeof UPLOAD_CONTENT_TYPES)[]; maxBytes: number }
> = {
  campo_foto: {
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: IMAGE_MAX_BYTES,
  },
  novedad_foto: {
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: IMAGE_MAX_BYTES,
  },
  visita_foto: {
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: IMAGE_MAX_BYTES,
  },
  analisis_pdf: { contentTypes: ['application/pdf'], maxBytes: PDF_MAX_BYTES },
};

export const SignUploadInput = z.object({
  campoId: UuidSchema,
  kind: z.enum(UPLOAD_KINDS),
  contentType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
});
export type SignUploadInput = z.infer<typeof SignUploadInput>;

export const SignUploadResponse = z.object({
  key: z.string(),
  uploadUrl: z.string().url(),
  method: z.literal('PUT'),
  headers: z.record(z.string()),
  expiresAt: z.string(),
});
export type SignUploadResponse = z.infer<typeof SignUploadResponse>;
