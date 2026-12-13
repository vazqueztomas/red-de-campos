import { z } from 'zod';

/** Modo super admin (área /admin, solo para los emails de `SUPERADMIN_EMAILS`). */
export const SuperAdminUnlockInput = z.object({ key: z.string().min(1).max(200) });

export const StatsPeriodo = z.enum(['dia', 'semana', 'mes']);
export type StatsPeriodo = z.infer<typeof StatsPeriodo>;

export const StatsQuery = z.object({
  periodo: StatsPeriodo.default('dia'),
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
});

export const STATS_METRICAS = [
  'registros',
  'activos',
  'campos',
  'lluvias',
  'solicitudes',
  'aprobadas',
  'invitaciones',
  'invitacionesAceptadas',
  'archivos',
  'errores',
] as const;
export type StatsMetrica = (typeof STATS_METRICAS)[number];

export type StatsPunto = { bucket: string } & Record<StatsMetrica, number>;

export interface StatsResponse {
  periodo: StatsPeriodo;
  desde: string;
  hasta: string;
  serie: StatsPunto[];
  /** Suma de cada métrica en el rango (para `activos`: personas distintas en todo el rango). */
  enRango: Record<StatsMetrica, number>;
  totales: {
    usuarios: number;
    usuariosSuspendidos: number;
    campos: number;
    camposOcultos: number;
    lluvias: number;
    accesosVigentes: number;
    solicitudesPendientes: number;
    reportesAbiertos: number;
  };
  embudo: { visitas: number; registros: number; conCampo: number; conLluvia: number };
}

export const PageQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export const SuspendInput = z.object({ motivo: z.string().trim().min(3).max(500) });
export const HideCampoInput = z.object({ motivo: z.string().trim().min(3).max(500) });
export const SetFlagInput = z.object({ enabled: z.boolean() });

export const EXPORT_KINDS = ['usuarios', 'campos', 'registros', 'auditoria'] as const;
export const ExportKind = z.enum(EXPORT_KINDS);
export type ExportKind = z.infer<typeof ExportKind>;

/** "11 5555-1234" → "•••• 1234". Sin teléfono: null. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits.length <= 4 ? '••••' : `•••• ${digits.slice(-4)}`;
}
