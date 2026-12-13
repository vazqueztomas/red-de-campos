import type { AdminAccion } from '@campos/shared/moderation';
import { api } from '@/lib/api';

export type ReporteStatus = 'abierto' | 'resuelto' | 'descartado';

export interface Reporte {
  id: string;
  campoId: string;
  campoName: string;
  campoHidden: boolean;
  reporterId: string;
  reporterNombre: string;
  tipo: 'es_mio' | 'falso' | 'duplicado' | 'otro';
  detalle: string | null;
  status: ReporteStatus;
  nota: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

/** `/admin/reportes` (moderadores) o `/superadmin/reportes` (super admin, queda auditado). */
export type ReportesBase = '/admin/reportes' | '/superadmin/reportes';

export const adminApi = {
  list: (status: ReporteStatus, base: ReportesBase = '/admin/reportes') =>
    api<{ items: Reporte[] }>(base, { query: { status } }),
  update: (
    id: string,
    body: { status: ReporteStatus; nota?: string; accion?: AdminAccion },
    base: ReportesBase = '/admin/reportes',
  ) => api(`${base}/${id}`, { method: 'PATCH', body }),
};
