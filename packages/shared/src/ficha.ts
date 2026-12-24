import { z } from 'zod';
import { UuidSchema } from './ids';
import { AptitudSchema, GeoPointSchema, GeoPolygonSchema } from './lotes';
import { NovedadSchema } from './novedades';
import { AnalisisOut } from './suelo';

const Iso = z.string();
const Fecha = z.string();

const AreaRefSchema = z.object({ id: UuidSchema, name: z.string() });
const LatLngSchema = z.object({ lat: z.number(), lng: z.number() });

/** Campo completo (`FullCampo`): solo con acceso vigente. */
export const FichaCampoSchema = z.object({
  id: UuidSchema,
  name: z.string(),
  localidad: z.string(),
  countryCode: z.string(),
  area1: AreaRefSchema.nullable(),
  area2: AreaRefSchema.nullable(),
  location: LatLngSchema,
  ubicacionAprox: LatLngSchema,
  superficieHa: z.number(),
  superficieRango: z.enum(['<100', '100–500', '500–1000', '1000–5000', '>5000']),
  fotoKey: z.string().nullable(),
  comoLlegar: z.string().nullable(),
  contactoNombre: z.string().nullable(),
  contactoTelefono: z.string().nullable(),
  showResponsableName: z.boolean(),
  hidden: z.boolean(),
  modoLotes: z.boolean(),
  createdBy: UuidSchema,
  createdAt: Iso,
  updatedAt: Iso,
});
export type FichaCampo = z.infer<typeof FichaCampoSchema>;

export const FichaCultivoSchema = z.object({
  id: UuidSchema,
  loteId: UuidSchema,
  campana: z.string(),
  cultivo: z.string(),
  fechaSiembra: Fecha.nullable(),
  fechaCosecha: Fecha.nullable(),
  rindeKgHa: z.number().nullable(),
  createdAt: Iso,
  updatedAt: Iso,
});
export type FichaCultivo = z.infer<typeof FichaCultivoSchema>;

export const FichaLoteSchema = z.object({
  id: UuidSchema,
  campoId: UuidSchema,
  name: z.string(),
  codigo: z.string().nullable(),
  notas: z.string().nullable(),
  superficieHa: z.number().nullable(),
  geom: GeoPolygonSchema.nullable(),
  punto: GeoPointSchema.nullable(),
  tipoSuelo: z.string().nullable(),
  serieSuelo: z.string().nullable(),
  aptitud: AptitudSchema.nullable(),
  isDefault: z.boolean(),
  createdAt: Iso,
  updatedAt: Iso,
  /** Cultivos de la campaña actual (más de uno si hay doble cultivo). */
  cultivosActuales: z.array(FichaCultivoSchema),
});
export type FichaLote = z.infer<typeof FichaLoteSchema>;

export const FichaLluviaSchema = z.object({
  id: UuidSchema,
  campoId: UuidSchema,
  pluviometroId: UuidSchema.nullable(),
  fecha: Fecha,
  mm: z.number(),
  nota: z.string().nullable(),
  createdBy: UuidSchema.nullable(),
  createdAt: Iso,
  updatedAt: Iso,
});
export type FichaLluvia = z.infer<typeof FichaLluviaSchema>;

export const FichaAcumuladosSchema = z.object({
  campana: z.string(),
  pluviometroId: UuidSchema.nullable(),
  total: z.object({ mmTotal: z.number(), diasConLluvia: z.number() }),
  /** Siempre 12, en orden cronológico desde el mes de inicio de campaña. */
  meses: z.array(z.object({ periodo: z.string(), mmTotal: z.number(), diasConLluvia: z.number() })),
});
export type FichaAcumulados = z.infer<typeof FichaAcumuladosSchema>;

/** Respuesta de `GET /v1/campos/:id/ficha`. */
export const FichaSchema = z.object({
  /** ISO. No entra en el ETag. */
  generatedAt: Iso,
  campo: FichaCampoSchema,
  /** Rol del usuario en el campo y vencimiento de su acceso (null = sin vencimiento). */
  role: z.enum(['responsable', 'editor', 'lector']),
  expiresAt: Iso.nullable(),
  lotes: z.array(FichaLoteSchema),
  /** Último análisis de cada lote (los lotes sin análisis no aparecen). */
  ultimoAnalisisPorLote: z.array(AnalisisOut),
  /** Las últimas 60, de la más reciente a la más antigua. */
  ultimasLluvias: z.array(FichaLluviaSchema),
  /** Pluviómetros del campo (para rotular series y filas de lluvia). Fichas viejas en caché no lo traen. */
  pluviometros: z.array(z.object({ id: UuidSchema, name: z.string() })),
  acumulados: z.object({
    campanaActual: z.string(),
    campanaAnterior: z.string(),
    /** Una serie por pluviómetro con datos, más la del campo sin pluviómetro (`pluviometroId: null`). */
    actual: z.array(FichaAcumuladosSchema),
    anterior: z.array(FichaAcumuladosSchema),
  }),
  /** Las últimas 20, con fotos firmadas (10 min). */
  ultimasNovedades: z.array(NovedadSchema),
});
export type Ficha = z.infer<typeof FichaSchema>;
