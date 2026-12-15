import { z } from 'zod';
import { UuidSchema } from './ids';

export const LABOR_TIPOS = [
  'siembra',
  'aplicacion',
  'fertilizacion',
  'labranza',
  'cosecha',
  'otro',
] as const;
export const LaborTipoSchema = z.enum(LABOR_TIPOS);
export type LaborTipo = z.infer<typeof LaborTipoSchema>;

export const LABOR_ESTADOS = ['planificada', 'hecha'] as const;
export const LaborEstadoSchema = z.enum(LABOR_ESTADOS);
export type LaborEstado = z.infer<typeof LaborEstadoSchema>;

const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (AAAA-MM-DD)');
const Texto = z.string().trim().max(120);

/** Datos propios de cada tipo (jsonb): sumar un campo no exige migrar. Todo opcional. */
export const LaborDetalleSchema = z
  .object({
    variedad: Texto.optional(),
    densidad: z.number().min(0).max(10_000_000).optional(),
    producto: Texto.optional(),
    dosis: z.number().min(0).max(100_000).optional(),
    unidad: Texto.optional(),
    objetivo: Texto.optional(),
    rindeKgHa: z.number().min(0).max(100_000).optional(),
    humedadPct: z.number().min(0).max(100).optional(),
  })
  .strict();
export type LaborDetalle = z.infer<typeof LaborDetalleSchema>;

/** Cuerpo de `PUT /campos/:id/labores/:laborId` (el UUID lo genera el cliente). */
export const LaborInput = z
  .object({
    loteId: UuidSchema,
    tipo: LaborTipoSchema,
    estado: LaborEstadoSchema.default('planificada'),
    fecha: Fecha,
    fechaFin: Fecha.nullish(),
    cultivo: Texto.nullish(),
    nota: z.string().trim().max(2000).default(''),
    detalle: LaborDetalleSchema.default({}),
  })
  .refine((v) => !v.fechaFin || v.fechaFin >= v.fecha, {
    message: 'La fecha de fin no puede ser anterior al inicio',
    path: ['fechaFin'],
  });
export type LaborInput = z.infer<typeof LaborInput>;

export const LaboresQuery = z.object({
  campana: z.string().trim().min(1).max(10).optional(),
  loteId: UuidSchema.optional(),
  tipo: LaborTipoSchema.optional(),
  estado: LaborEstadoSchema.optional(),
});
export type LaboresQuery = z.infer<typeof LaboresQuery>;

export const LaborSchema = z.object({
  id: UuidSchema,
  campoId: UuidSchema,
  loteId: UuidSchema,
  loteNombre: z.string(),
  campana: z.string(),
  tipo: LaborTipoSchema,
  estado: LaborEstadoSchema,
  fecha: z.string(),
  fechaFin: z.string().nullable(),
  cultivo: z.string().nullable(),
  nota: z.string(),
  detalle: LaborDetalleSchema,
  createdAt: z.string(),
});
export type Labor = z.infer<typeof LaborSchema>;

export const LaboresResponseSchema = z.object({
  labores: z.array(LaborSchema),
  /** Campañas con al menos una labor, más reciente primero; la actual siempre está. */
  campanas: z.array(z.string()),
  campanaActual: z.string(),
});
export type LaboresResponse = z.infer<typeof LaboresResponseSchema>;
