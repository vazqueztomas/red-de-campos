import { z } from 'zod';
import { UuidSchema } from './ids';

export const MAX_NOVEDAD_FOTOS = 6;

const Fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Fecha inválida');

const Texto = z.string().trim().min(1).max(4000);
const FotoKeys = z.array(z.string().min(1).max(300)).max(MAX_NOVEDAD_FOTOS);

/** Cuerpo de `POST /campos/:id/novedades`. */
export const NovedadInput = z.object({
  fecha: Fecha,
  texto: Texto,
  loteId: UuidSchema.nullish(),
  fotoKeys: FotoKeys.default([]),
});
export type NovedadInput = z.infer<typeof NovedadInput>;

/** Cuerpo de `PATCH /novedades/:id` (todo opcional; `loteId: null` desvincula el lote). */
export const NovedadPatch = z
  .object({
    fecha: Fecha,
    texto: Texto,
    loteId: UuidSchema.nullable(),
    fotoKeys: FotoKeys,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Sin cambios');
export type NovedadPatch = z.infer<typeof NovedadPatch>;

export const NovedadesQuery = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type NovedadesQuery = z.infer<typeof NovedadesQuery>;

export const NovedadFotoSchema = z.object({ key: z.string(), url: z.string() });

export const NovedadSchema = z.object({
  id: UuidSchema,
  campoId: UuidSchema,
  loteId: UuidSchema.nullable(),
  authorId: UuidSchema,
  authorNombre: z.string(),
  fecha: z.string(),
  texto: z.string(),
  fotos: z.array(NovedadFotoSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Novedad = z.infer<typeof NovedadSchema>;

export const NovedadesPageSchema = z.object({
  novedades: z.array(NovedadSchema),
  nextCursor: z.string().nullable(),
});
export type NovedadesPage = z.infer<typeof NovedadesPageSchema>;
