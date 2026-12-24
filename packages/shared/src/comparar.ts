import { z } from 'zod';
import type { ClimaFuente } from './clima';

export const MAX_CAMPANAS_COMPARAR = 4;

/** Query de `GET /campos/:id/comparar`. `campanas` = etiquetas separadas por coma (`2025/26,2024/25`). */
export const CompararQuery = z.object({
  campanas: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? [
            ...new Set(
              v
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
            ),
          ]
        : [],
    )
    .pipe(
      z.array(z.string().regex(/^\d{4}(\/\d{2})?$/, 'Campaña inválida')).max(MAX_CAMPANAS_COMPARAR),
    ),
});
export type CompararQuery = z.infer<typeof CompararQuery>;

export interface CompararMes {
  /** `2025-07` */
  mes: string;
  /** null = sin ningún dato (ni cargado ni estimado) o mes futuro. */
  mm: number | null;
}

export interface CompararCampana {
  campana: string;
  desde: string;
  hasta: string;
  /** La campaña todavía no terminó (se compara con lo que va). */
  parcial: boolean;
  totalMm: number | null;
  diasConLluvia: number;
  /** Días con dato (cargado o estimado) y cuántos salieron de la estimación satelital. */
  diasConDato: number;
  diasEstimados: number;
  /** 12 meses desde el inicio de la campaña. */
  mensual: CompararMes[];
  /** mm acumulados al final de cada día de la campaña (índice 0 = primer día); corta en hoy. */
  acumulado: number[];
}

export interface CompararNormal {
  /** Campañas completas promediadas. */
  campanas: number;
  totalMm: number;
  /** Promedio por mes (mismo orden que `mensual`). */
  mensual: Array<number | null>;
}

export interface CompararCultivo {
  campana: string;
  cultivo: string;
  fechaSiembra: string | null;
  fechaCosecha: string | null;
  rindeKgHa: number | null;
  /** mm entre siembra y cosecha (null si faltan fechas o hay pocos datos). */
  cicloMm: number | null;
  /** Parte del ciclo salió de la estimación satelital. */
  cicloEstimado: boolean;
}

export interface CompararLote {
  loteId: string;
  nombre: string;
  cultivos: CompararCultivo[];
}

/** Lo que se hizo en una campaña: labores, visitas, novedades, análisis y superficie por cultivo. */
export interface CompararActividad {
  campana: string;
  /** Labores hechas por tipo (`siembra`, `cosecha`, ...). */
  laboresHechas: Record<string, number>;
  laboresPlanificadas: number;
  visitas: number;
  novedades: number;
  analisisSuelo: number;
  /** Lotes con cultivo cargado y suma de su superficie (null si ningún lote tiene superficie). */
  lotesConCultivo: number;
  haSembradas: number | null;
  /** Rinde promedio ponderado por superficie (simple si ningún lote tiene superficie). */
  rindePromedioKgHa: number | null;
  porCultivo: Array<{
    cultivo: string;
    lotes: number;
    ha: number | null;
    rindeKgHa: number | null;
  }>;
}

export interface CompararResponse {
  fuente: ClimaFuente;
  estado: 'ok' | 'cargando';
  incluyePluviometros: true;
  campanaActual: string;
  /** Campañas que se pueden elegir (más nueva primero). */
  disponibles: string[];
  /** Campañas devueltas, en el orden pedido (default: actual y las dos anteriores). */
  campanas: CompararCampana[];
  /** null con menos de 3 campañas completas de historia satelital. */
  normal: CompararNormal | null;
  lotes: CompararLote[];
  /** Misma lista y orden que `campanas`. */
  actividad: CompararActividad[];
}

export const MAX_LOTES_COMPARAR = 4;
export const MAX_CAMPOS_COMPARAR = 4;

const Ids = (max: number) =>
  z
    .string()
    .optional()
    .transform((v) =>
      v
        ? [
            ...new Set(
              v
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
            ),
          ]
        : [],
    )
    .pipe(z.array(z.string().uuid()).max(max));

const CampanaEtiqueta = z.string().regex(/^\d{4}(\/\d{2})?$/, 'Campaña inválida');

/** Query de `GET /campos/:id/comparar/lotes`. */
export const CompararLotesQuery = z.object({
  ids: Ids(MAX_LOTES_COMPARAR),
  campana: CampanaEtiqueta.optional(),
});
export type CompararLotesQuery = z.infer<typeof CompararLotesQuery>;

/** Query de `GET /me/comparar-campos`. */
export const CompararCamposQuery = z.object({
  ids: Ids(MAX_CAMPOS_COMPARAR),
  campana: CampanaEtiqueta.optional(),
});
export type CompararCamposQuery = z.infer<typeof CompararCamposQuery>;

export interface CompararAnalisis {
  fecha: string;
  profundidadDesdeCm: number | null;
  profundidadHastaCm: number | null;
  ph: number | null;
  moPct: number | null;
  pPpm: number | null;
  nNitratosPpm: number | null;
}

export interface CompararLoteDetalle {
  loteId: string;
  nombre: string;
  codigo: string | null;
  superficieHa: number | null;
  tipoSuelo: string | null;
  serieSuelo: string | null;
  aptitud: string | null;
  /** Cultivos de la campaña elegida. */
  cultivos: Array<{
    cultivo: string;
    fechaSiembra: string | null;
    fechaCosecha: string | null;
    rindeKgHa: number | null;
  }>;
  /** Cultivo y rinde de cada campaña con datos, más nueva primero (rotación). */
  historial: Array<{ campana: string; cultivo: string; rindeKgHa: number | null }>;
  /** Último análisis y el anterior (para ver el cambio); null si no hay. */
  sueloUltimo: CompararAnalisis | null;
  sueloAnterior: CompararAnalisis | null;
  analisisTotal: number;
  laboresHechas: Record<string, number>;
  laboresPlanificadas: number;
  visitas: number;
  novedades: number;
}

export interface CompararLotesResponse {
  campana: string;
  campanaActual: string;
  disponibles: string[];
  /** Todos los lotes del campo, para elegir. */
  lotesDisponibles: Array<{ loteId: string; nombre: string }>;
  lotes: CompararLoteDetalle[];
}

export interface CompararCampoItem {
  campoId: string;
  nombre: string;
  zona: string | null;
  cantLotes: number;
  haTotales: number | null;
  /** Lluvia de la campaña pedida (cargada o estimada). */
  lluvia: CompararCampana;
  actividad: CompararActividad;
}

export interface CompararCamposResponse {
  campana: string;
  /** Campos a los que tengo acceso completo vigente, para elegir. */
  disponibles: Array<{ campoId: string; nombre: string }>;
  campos: CompararCampoItem[];
  estado: 'ok' | 'cargando';
}
