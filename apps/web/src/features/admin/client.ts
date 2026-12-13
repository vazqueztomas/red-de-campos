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

export const adminApi = {
  list: (status: ReporteStatus) =>
    api<{ items: Reporte[] }>('/admin/reportes', { query: { status } }),
  update: (id: string, body: { status: ReporteStatus; nota?: string; accion?: AdminAccion }) =>
    api(`/admin/reportes/${id}`, { method: 'PATCH', body }),
};
