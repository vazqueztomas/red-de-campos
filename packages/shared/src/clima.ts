import { z } from 'zod';

const Fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Fecha inválida');

export const AGRUPACIONES = ['dia', 'semana', 'mes', 'campana'] as const;
export type Agrupacion = (typeof AGRUPACIONES)[number];

/** Query de `GET /campos/:id/clima`. Sin fechas: los últimos 365 días. */
export const ClimaQuery = z
  .object({
    desde: Fecha.optional(),
    hasta: Fecha.optional(),
    agrupar: z.enum(AGRUPACIONES).default('mes'),
  })
  .refine((q) => !q.desde || !q.hasta || q.desde <= q.hasta, {
    message: '`desde` no puede ser posterior a `hasta`',
    path: ['desde'],
  });
export type ClimaQuery = z.infer<typeof ClimaQuery>;

/** Query de `GET /campos/:id/clima/resumen` (condiciones previas a una fecha; default hoy). */
export const ClimaResumenQuery = z.object({ fecha: Fecha.optional() });
export type ClimaResumenQuery = z.infer<typeof ClimaResumenQuery>;

export interface ClimaFuente {
  nombre: string;
  url: string;
  licencia: string;
  /** Tamaño aproximado de la celda de grilla. */
  resolucion: string;
}

/**
 * Cómo se estimó la lluvia de los días sin pluviómetro. `estaciones`: promedio ponderado por
 * distancia de las estaciones de INTA más cercanas; `satelite`: CHIRPS, donde no hay estaciones
 * a menos de 100 km. `origen: null`: sin estimación reciente (se usa NASA POWER en lo histórico).
 */
export interface LluviaEstimacion {
  origen: 'estaciones' | 'satelite' | null;
  estaciones: number | null;
  distanciaMinKm: number | null;
  distanciaMaxKm: number | null;
  fuente: ClimaFuente | null;
}

/**
 * Un período del historial. La lluvia `lluviaMm` combina: el día que hay carga de pluviómetro manda
 * ese dato; el resto se completa con la estimación satelital (`diasEstimados`).
 */
export interface ClimaPeriodo {
  /** `2026-11-03` (día), `2026-11-02` (lunes de la semana), `2026-11` (mes), `2025/26` (campaña). */
  periodo: string;
  desde: string;
  hasta: string;
  lluviaMm: number | null;
  /** Suma de lo cargado en pluviómetros (null sin acceso o sin cargas en el período). */
  lluviaPluviometroMm: number | null;
  /** Suma de la estimación satelital en el período (todos los días con dato). */
  lluviaEstimadaMm: number | null;
  diasPluviometro: number;
  /** Días en los que la lluvia combinada sale de la estimación. */
  diasEstimados: number;
  tmaxProm: number | null;
  tminProm: number | null;
  /** Humedad del suelo como fracción de saturación (0 a 1). */
  humedadSuperficialProm: number | null;
  humedadRaicesProm: number | null;
}

export type ClimaEstado = 'ok' | 'cargando';

export interface ClimaResponse {
  /** Fuente de temperatura, humedad y de la lluvia histórica (NASA POWER). */
  fuente: ClimaFuente;
  /** Fuente de la lluvia estimada reciente. */
  lluvia: LluviaEstimacion;
  estado: ClimaEstado;
  /** Último día con dato satelital guardado. */
  actualizadoHasta: string | null;
  agrupar: Agrupacion;
  desde: string;
  hasta: string;
  /** true si la serie incluye lo cargado en los pluviómetros (solo con acceso al campo). */
  incluyePluviometros: boolean;
  serie: ClimaPeriodo[];
}

export interface ClimaVentana {
  dias: number;
  lluviaMm: number | null;
  diasEstimados: number;
  /** Promedio de la misma ventana en años anteriores (null con menos de 3 años). */
  lluviaNormalMm: number | null;
}

export interface ClimaResumen {
  fuente: ClimaFuente;
  lluvia: LluviaEstimacion;
  estado: ClimaEstado;
  fecha: string;
  actualizadoHasta: string | null;
  incluyePluviometros: boolean;
  ventanas: ClimaVentana[];
  /** Días desde la última lluvia de 10 mm o más (null si no hubo en el historial). */
  diasDesdeLluviaFuerte: number | null;
  ultimaLluviaFuerte: string | null;
  tmediaProm30: number | null;
  humedadSuperficial: { actual: number | null; hace30Dias: number | null };
  humedadRaices: { actual: number | null; hace30Dias: number | null };
}
