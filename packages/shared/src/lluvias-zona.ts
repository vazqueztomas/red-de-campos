import { z } from 'zod';
import { UuidSchema } from './ids';

/**
 * Mapa de lluvias de la zona y pronóstico (`/clima`). La lluvia de la zona agrega, por celda de
 * la grilla, solo campos cuyo responsable eligió mostrar lluvias (`datos_publicos`), y nunca se
 * muestra una celda con menos de `MIN_CAMPOS_ZONA` campos: así no se puede deducir la lluvia de
 * un campo puntual.
 */

/** Cantidad mínima de campos para mostrar una celda con datos de campos. */
export const MIN_CAMPOS_ZONA = 3;
/** Lado de la celda de campos, en grados (≈ 25 km). Se arma con la ubicación PÚBLICA. */
export const ZONA_CELDA = 0.25;

export const PeriodoZona = z.enum(['7d', '30d', 'campana']);
export type PeriodoZona = z.infer<typeof PeriodoZona>;

export const LluviasZonasQuery = z.object({ periodo: PeriodoZona.default('7d') });
export type LluviasZonasQuery = z.infer<typeof LluviasZonasQuery>;

export const FuenteDto = z.object({ nombre: z.string(), url: z.string(), licencia: z.string() });
export type FuenteDto = z.infer<typeof FuenteDto>;

export const ZonaCeldaDto = z.object({
  /** [oeste, sur, este, norte] */
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  mm: z.number(),
  /** Cantidad de campos que aportan; null en las celdas estimadas por satélite. */
  campos: z.number().int().nullable(),
  fuente: z.enum(['campos', 'estimada']),
});
export type ZonaCeldaDto = z.infer<typeof ZonaCeldaDto>;

export const LluviasZonasDto = z.object({
  periodo: PeriodoZona,
  desde: z.string(),
  hasta: z.string(),
  minCampos: z.number().int(),
  celdas: z.array(ZonaCeldaDto),
  /** Fuente de las celdas estimadas (null si no hay ninguna). */
  fuenteEstimada: FuenteDto.nullable(),
});
export type LluviasZonasDto = z.infer<typeof LluviasZonasDto>;

/** `GET /v1/pronostico?campoId=` o `?lat=&lng=`: un campo o un punto del mapa. */
export const PronosticoQuery = z
  .object({
    campoId: UuidSchema.optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine(
    (q) =>
      q.campoId !== undefined
        ? q.lat === undefined && q.lng === undefined
        : q.lat !== undefined && q.lng !== undefined,
    { message: 'Pasá campoId, o lat y lng' },
  );
export type PronosticoQuery = z.infer<typeof PronosticoQuery>;

export const PronosticoDto = z.object({
  lugar: z.object({
    tipo: z.enum(['campo', 'punto']),
    nombre: z.string().nullable(),
    /** Centro de la celda del pronóstico (0,1°), nunca el punto exacto. */
    lat: z.number(),
    lng: z.number(),
    /** true si se usó la ubicación pública (zona aproximada) en vez de la real. */
    aproximado: z.boolean(),
  }),
  /** Lluvia prevista por día (hoy y los próximos), en mm. Vacío si no hay pronóstico. */
  dias: z.array(z.object({ fecha: z.string(), mm: z.number() })),
  mm3d: z.number().nullable(),
  mm7d: z.number().nullable(),
  fuente: FuenteDto.nullable(),
});
export type PronosticoDto = z.infer<typeof PronosticoDto>;

/** Esquina suroeste de la celda de `paso` grados que contiene al punto. */
export function celdaZona(lat: number, lng: number, paso = ZONA_CELDA) {
  const s = Math.floor(lat / paso) * paso;
  const w = Math.floor(lng / paso) * paso;
  const r = (v: number) => Math.round(v * 1e4) / 1e4;
  return { key: `${r(s)},${r(w)}`, bbox: [r(w), r(s), r(w + paso), r(s + paso)] as const };
}

/** Mediana (promedio de los dos del medio si es par). */
export function mediana(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
