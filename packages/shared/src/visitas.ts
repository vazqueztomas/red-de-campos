import { z } from 'zod';
import { UuidSchema } from './ids';

export const MAX_VISITA_FOTOS = 6;
/** Ventana en la que el autor puede editar o borrar su visita. */
export const VISITA_EDIT_WINDOW_HOURS = 24;

const FotoKeys = z.array(z.string().min(1).max(300)).max(MAX_VISITA_FOTOS);

export const VisitaUbicacionSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type VisitaUbicacion = z.infer<typeof VisitaUbicacionSchema>;

/** Cuerpo de `PUT /campos/:id/visitas/:visitaId` (el UUID lo genera el cliente). */
export const VisitaInput = z.object({
  visitadaAt: z.string().datetime({ offset: true }),
  nota: z.string().trim().max(4000).default(''),
  loteId: UuidSchema.nullish(),
  ubicacion: VisitaUbicacionSchema.nullish(),
  precisionM: z.number().int().min(0).max(100000).nullish(),
  fotoKeys: FotoKeys.default([]),
});
export type VisitaInput = z.infer<typeof VisitaInput>;

export const VisitasQuery = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  loteId: UuidSchema.optional(),
  authorId: UuidSchema.optional(),
});
export type VisitasQuery = z.infer<typeof VisitasQuery>;

export const VisitaFotoSchema = z.object({ key: z.string(), url: z.string() });

export const VisitaSchema = z.object({
  id: UuidSchema,
  campoId: UuidSchema,
  campoNombre: z.string().optional(),
  loteId: UuidSchema.nullable(),
  loteNombre: z.string().nullable(),
  authorId: UuidSchema,
  authorNombre: z.string(),
  visitadaAt: z.string(),
  nota: z.string(),
  ubicacion: VisitaUbicacionSchema.nullable(),
  precisionM: z.number().nullable(),
  fotos: z.array(VisitaFotoSchema),
  /** El que consulta puede editarla/borrarla ahora. */
  editable: z.boolean(),
  createdAt: z.string(),
});
export type Visita = z.infer<typeof VisitaSchema>;

export const VisitasPageSchema = z.object({
  visitas: z.array(VisitaSchema),
  nextCursor: z.string().nullable(),
});
export type VisitasPage = z.infer<typeof VisitasPageSchema>;
