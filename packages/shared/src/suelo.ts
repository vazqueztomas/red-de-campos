import { z } from 'zod';
import { UuidSchema } from './ids';

const Fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Fecha inválida');

/** Rangos válidos de los parámetros principales. */
export const SUELO_RANGOS = {
  ph: { min: 3, max: 10 },
  moPct: { min: 0, max: 20 },
  pPpm: { min: 0, max: 500 },
} as const;

/** Un parámetro extra del análisis: `{ valor, unidad }`. */
export const OtroParametroSchema = z.object({
  valor: z.number().finite(),
  unidad: z.string().trim().min(1).max(20),
});

/** `otros`: clave del parámetro (p. ej. `zn`, `s`) → `{ valor, unidad }`. */
export const OtrosSchema = z
  .record(z.string().trim().min(1).max(40), OtroParametroSchema)
  .refine((o) => Object.keys(o).length <= 50, 'Demasiados parámetros');
export type Otros = z.infer<typeof OtrosSchema>;

const analisisFields = {
  loteId: UuidSchema,
  fecha: Fecha,
  profundidadDesdeCm: z.number().int().min(0).max(1000).nullish(),
  profundidadHastaCm: z.number().int().min(0).max(1000).nullish(),
  laboratorio: z.string().trim().max(120).nullish(),
  ph: z.number().min(SUELO_RANGOS.ph.min).max(SUELO_RANGOS.ph.max).nullish(),
  moPct: z.number().min(SUELO_RANGOS.moPct.min).max(SUELO_RANGOS.moPct.max).nullish(),
  pPpm: z.number().min(SUELO_RANGOS.pPpm.min).max(SUELO_RANGOS.pPpm.max).nullish(),
  nNitratosPpm: z.number().min(0).max(10_000).nullish(),
  otros: OtrosSchema.optional(),
  /** Clave devuelta por `POST /uploads/sign` con `kind: 'analisis_pdf'`. */
  pdfKey: z.string().min(1).max(300).nullish(),
};

const profundidadOk = (v: {
  profundidadDesdeCm?: number | null;
  profundidadHastaCm?: number | null;
}) =>
  v.profundidadDesdeCm == null ||
  v.profundidadHastaCm == null ||
  v.profundidadDesdeCm < v.profundidadHastaCm;
const profundidadMsg = {
  message: 'La profundidad desde debe ser menor que hasta',
  path: ['profundidadHastaCm'],
};

/** Cuerpo de `POST /campos/:id/analisis-suelo`. `loteId` obligatorio. */
export const AnalisisInput = z.object(analisisFields).refine(profundidadOk, profundidadMsg);
export type AnalisisInput = z.infer<typeof AnalisisInput>;

/** Cuerpo de `PATCH /campos/:id/analisis-suelo/:analisisId` (parcial; `pdfKey: null` quita el PDF). */
export const UpdateAnalisisInput = z
  .object(analisisFields)
  .partial()
  .refine(profundidadOk, profundidadMsg);
export type UpdateAnalisisInput = z.infer<typeof UpdateAnalisisInput>;

export const AnalisisQuery = z.object({
  loteId: UuidSchema.optional(),
  desde: Fecha.optional(),
  hasta: Fecha.optional(),
});
export type AnalisisQuery = z.infer<typeof AnalisisQuery>;

/** Análisis tal como lo devuelve la API (`pdfUrl` firmada, 10 min, solo si hay PDF). */
export const AnalisisOut = z.object({
  id: UuidSchema,
  campoId: UuidSchema,
  loteId: UuidSchema,
  fecha: z.string(),
  profundidadDesdeCm: z.number().nullable(),
  profundidadHastaCm: z.number().nullable(),
  laboratorio: z.string().nullable(),
  ph: z.number().nullable(),
  moPct: z.number().nullable(),
  pPpm: z.number().nullable(),
  nNitratosPpm: z.number().nullable(),
  otros: OtrosSchema,
  pdfKey: z.string().nullable(),
  pdfUrl: z.string().nullable(),
  createdBy: UuidSchema.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AnalisisOut = z.infer<typeof AnalisisOut>;
