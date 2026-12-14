import { z } from 'zod';
import { UuidSchema } from './ids';

/** Qué quiere decir la persona: una idea, un problema, un elogio u otra cosa. */
export const OPINION_TIPOS = ['idea', 'problema', 'elogio', 'otro'] as const;
export const OpinionTipo = z.enum(OPINION_TIPOS);
export type OpinionTipo = z.infer<typeof OpinionTipo>;

export const OPINION_MENSAJE_MAX = 1000;

/**
 * Envío de una opinión (con o sin sesión). `clientId` lo genera el navegador: reenviar la misma
 * opinión (p. ej. desde la cola sin conexión) nunca la duplica. `sitio` es un campo trampa
 * invisible para personas: si viene con algo, es un robot y se descarta en silencio.
 */
export const CreateOpinionInput = z.object({
  clientId: UuidSchema,
  puntaje: z.number().int().min(1).max(5),
  tipo: OpinionTipo.default('otro'),
  mensaje: z.string().trim().max(OPINION_MENSAJE_MAX).optional(),
  /** Acepta que lo contactemos por esta opinión. */
  contactoOk: z.boolean().default(false),
  /** Cómo contactarlo (email o teléfono); solo sirve si `contactoOk`. Sin sesión es obligatorio para eso. */
  contacto: z.string().trim().max(120).optional(),
  /** Pantalla desde donde se envió ('landing', 'inicio', 'campo', ...). */
  pantalla: z
    .string()
    .trim()
    .max(40)
    .regex(/^[a-z0-9_/-]*$/)
    .optional(),
  version: z.string().trim().max(40).optional(),
  sitio: z.string().max(200).optional(),
});
export type CreateOpinionInput = z.infer<typeof CreateOpinionInput>;

export const ListOpinionesQuery = z.object({
  leida: z.enum(['si', 'no']).optional(),
  tipo: OpinionTipo.optional(),
  puntaje: z.coerce.number().int().min(1).max(5).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ListOpinionesQuery = z.infer<typeof ListOpinionesQuery>;

export const UpdateOpinionInput = z.object({ leida: z.boolean() });

export interface OpinionItem {
  id: string;
  puntaje: number;
  tipo: OpinionTipo;
  mensaje: string | null;
  contactoOk: boolean;
  contacto: string | null;
  pantalla: string | null;
  version: string | null;
  leidaAt: string | null;
  createdAt: string;
  autor: { id: string; nombre: string; email: string } | null;
}

export interface OpinionesResponse {
  items: OpinionItem[];
  total: number;
  page: number;
  pageSize: number;
  resumen: {
    total: number;
    sinLeer: number;
    promedio: number | null;
    porPuntaje: Record<'1' | '2' | '3' | '4' | '5', number>;
  };
}
