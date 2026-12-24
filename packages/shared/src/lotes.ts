import { z } from 'zod';

const Position = z
  .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
  .rest(z.number());

export const GeoPointSchema = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
});

/** Polígono GeoJSON: anillos cerrados de al menos 4 posiciones. La validez topológica la chequea PostGIS. */
export const GeoPolygonSchema = z.object({
  type: z.literal('Polygon'),
  coordinates: z
    .array(
      z
        .array(Position)
        .min(4)
        .refine(
          (ring) => {
            const a = ring[0]!;
            const b = ring[ring.length - 1]!;
            return a[0] === b[0] && a[1] === b[1];
          },
          { message: 'El anillo del polígono debe estar cerrado' },
        ),
    )
    .min(1),
});

export const AptitudSchema = z.enum(['agricola', 'ganadero', 'mixto']);

const loteFields = {
  name: z.string().trim().min(1).max(120),
  codigo: z.string().trim().min(1).max(20),
  notas: z.string().trim().min(1).max(2000),
  superficieHa: z.number().positive().max(1_000_000),
  geom: GeoPolygonSchema,
  punto: GeoPointSchema,
  tipoSuelo: z.string().trim().max(120),
  serieSuelo: z.string().trim().max(120),
  aptitud: AptitudSchema,
};

export const CreateLoteInput = z.object({
  name: loteFields.name,
  codigo: loteFields.codigo.nullish(),
  notas: loteFields.notas.nullish(),
  superficieHa: loteFields.superficieHa.optional(),
  geom: loteFields.geom.optional(),
  punto: loteFields.punto.optional(),
  tipoSuelo: loteFields.tipoSuelo.optional(),
  serieSuelo: loteFields.serieSuelo.optional(),
  aptitud: loteFields.aptitud.optional(),
});
export type CreateLoteInput = z.infer<typeof CreateLoteInput>;

export const UpdateLoteInput = z
  .object({
    name: loteFields.name,
    codigo: loteFields.codigo.nullable(),
    notas: loteFields.notas.nullable(),
    superficieHa: loteFields.superficieHa.nullable(),
    geom: loteFields.geom.nullable(),
    punto: loteFields.punto.nullable(),
    tipoSuelo: loteFields.tipoSuelo.nullable(),
    serieSuelo: loteFields.serieSuelo.nullable(),
    aptitud: loteFields.aptitud.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nada para actualizar' });
export type UpdateLoteInput = z.infer<typeof UpdateLoteInput>;

const Campana = z.string().regex(/^\d{4}(\/\d{2})?$/, 'Campaña inválida (ej. 2025/26)');
const Fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)');

const cultivoFields = {
  campana: Campana,
  cultivo: z.string().trim().min(1).max(80),
  fechaSiembra: Fecha,
  fechaCosecha: Fecha,
  rindeKgHa: z.number().min(0).max(30000),
};

export const CreateCultivoInput = z
  .object({
    campana: cultivoFields.campana,
    cultivo: cultivoFields.cultivo,
    fechaSiembra: cultivoFields.fechaSiembra.nullish(),
    fechaCosecha: cultivoFields.fechaCosecha.nullish(),
    rindeKgHa: cultivoFields.rindeKgHa.nullish(),
  })
  .refine((v) => !v.fechaSiembra || !v.fechaCosecha || v.fechaCosecha >= v.fechaSiembra, {
    path: ['fechaCosecha'],
    message: 'La cosecha no puede ser anterior a la siembra',
  });
export type CreateCultivoInput = z.infer<typeof CreateCultivoInput>;

export const UpdateCultivoInput = z
  .object({
    campana: cultivoFields.campana,
    cultivo: cultivoFields.cultivo,
    fechaSiembra: cultivoFields.fechaSiembra.nullable(),
    fechaCosecha: cultivoFields.fechaCosecha.nullable(),
    rindeKgHa: cultivoFields.rindeKgHa.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nada para actualizar' })
  .refine((v) => !v.fechaSiembra || !v.fechaCosecha || v.fechaCosecha >= v.fechaSiembra, {
    path: ['fechaCosecha'],
    message: 'La cosecha no puede ser anterior a la siembra',
  });
export type UpdateCultivoInput = z.infer<typeof UpdateCultivoInput>;
