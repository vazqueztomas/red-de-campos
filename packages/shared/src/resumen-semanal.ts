import { z } from 'zod';
import { UuidSchema } from './ids';

export const ResumenSemanalParams = z.object({ id: UuidSchema });

/** Query del PDF: `semana` es el lunes (YYYY-MM-DD). Sin el parámetro: la última semana completa. */
export const ResumenSemanalQuery = z.object({
  semana: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD)')
    .optional(),
});

export interface SemanaResumenDto {
  /** Lunes de la semana. */
  desde: string;
  /** Domingo de la semana (o hoy si la semana no terminó). */
  hasta: string;
  completa: boolean;
  mm: number;
  diasConLluvia: number;
  novedades: number;
}

export interface ResumenSemanalListDto {
  semanas: SemanaResumenDto[];
}
