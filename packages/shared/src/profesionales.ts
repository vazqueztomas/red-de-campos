import { z } from 'zod';
import { UuidSchema } from './ids';
import { MemberRole } from './members';

/** Tipos de profesional que pueden figurar en el directorio. */
export const PROFESIONAL_TIPOS = ['muestreador', 'agronomo', 'contratista', 'otro'] as const;
export const ProfesionalTipo = z.enum(PROFESIONAL_TIPOS);
export type ProfesionalTipo = z.infer<typeof ProfesionalTipo>;

export const MAX_ESPECIALIDADES = 8;
export const MAX_PARTIDOS = 10;

/** Perfil propio. Nace oculto: solo aparece en el directorio si la persona lo activa. */
export const PerfilProfesionalInput = z.object({
  visible: z.boolean(),
  tipo: ProfesionalTipo,
  especialidades: z.array(z.string().trim().min(1).max(40)).max(MAX_ESPECIALIDADES).default([]),
  bio: z.string().trim().max(500).default(''),
  area1Id: UuidSchema.nullable().default(null),
  area2Ids: z.array(UuidSchema).max(MAX_PARTIDOS).default([]),
});
export type PerfilProfesionalInput = z.input<typeof PerfilProfesionalInput>;

export const ZonaDto = z.object({
  id: UuidSchema,
  name: z.string(),
  level: z.number().int(),
});
export type ZonaDto = z.infer<typeof ZonaDto>;

export const PerfilPropioSchema = z.object({
  visible: z.boolean(),
  /** El super admin lo ocultó: no aparece aunque `visible` sea true. */
  moderado: z.boolean(),
  tipo: ProfesionalTipo,
  especialidades: z.array(z.string()),
  bio: z.string(),
  countryCode: z.string().nullable(),
  area1Id: UuidSchema.nullable(),
  area2Ids: z.array(UuidSchema),
  camposVisitados: z.number().int(),
});
export type PerfilPropio = z.infer<typeof PerfilPropioSchema>;

/** Lo que ve cualquier persona con sesión: nunca teléfono, email ni datos de campos ajenos. */
export const ProfesionalSchema = z.object({
  id: UuidSchema,
  nombre: z.string(),
  empresa: z.string().nullable(),
  tipo: ProfesionalTipo,
  especialidades: z.array(z.string()),
  bio: z.string(),
  zonas: z.array(ZonaDto),
  /** Cantidad de campos distintos donde tuvo acceso (sin nombres). */
  camposVisitados: z.number().int(),
  /** Partidos donde trabajó (sin nombres de campos). */
  partidosVisitados: z.array(z.string()),
});
export type Profesional = z.infer<typeof ProfesionalSchema>;

export const ProfesionalesPageSchema = z.object({
  profesionales: z.array(ProfesionalSchema),
  nextCursor: z.string().nullable(),
});
export type ProfesionalesPage = z.infer<typeof ProfesionalesPageSchema>;

export const ProfesionalesQuery = z.object({
  q: z.string().trim().max(80).optional(),
  tipo: ProfesionalTipo.optional(),
  area1Id: UuidSchema.optional(),
  area2Id: UuidSchema.optional(),
  cursor: z.string().max(200).optional(),
});
export type ProfesionalesQuery = z.infer<typeof ProfesionalesQuery>;

/** "Invitar a mi campo": da acceso directo (el profesional recibe un aviso). */
export const InvitarProfesionalInput = z.object({
  campoId: UuidSchema,
  role: MemberRole.exclude(['responsable']).default('lector'),
  /** Días de acceso; null = sin vencimiento. */
  accessDays: z.number().int().min(1).max(3650).nullable().default(30),
});
export type InvitarProfesionalInput = z.input<typeof InvitarProfesionalInput>;

export const ModerarProfesionalInput = z.object({ oculto: z.boolean() });
