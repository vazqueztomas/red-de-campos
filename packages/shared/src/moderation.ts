import { z } from 'zod';
import { UuidSchema } from './ids';

export const ReporteTipo = z.enum(['es_mio', 'falso', 'duplicado', 'otro']);
export const ReporteStatus = z.enum(['abierto', 'resuelto', 'descartado']);

export const CreateReporteInput = z.object({
  tipo: ReporteTipo,
  detalle: z.string().trim().max(2000).optional(),
});
export type CreateReporteInput = z.infer<typeof CreateReporteInput>;

export const AdminAccion = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('transferir_responsable'), userId: UuidSchema }),
  z.object({ tipo: z.literal('ocultar_campo') }),
]);
export type AdminAccion = z.infer<typeof AdminAccion>;

export const ListReportesQuery = z.object({ status: ReporteStatus.optional() });

export const UpdateReporteInput = z.object({
  status: ReporteStatus,
  nota: z.string().trim().max(2000).optional(),
  accion: AdminAccion.optional(),
});
export type UpdateReporteInput = z.infer<typeof UpdateReporteInput>;

export const UsageSummaryQuery = z.object({
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
});
