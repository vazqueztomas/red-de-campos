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
}
