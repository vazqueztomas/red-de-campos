import type { OpinionesResponse, OpinionTipo } from '@campos/shared/opiniones';
import type { ExportKind, StatsPeriodo, StatsResponse } from '@campos/shared/superadmin';
import { api } from '@/lib/api';
import { API_BASE } from '@/lib/config';
import { clearOfflineData } from '@/lib/offline';

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SaUser {
  id: string;
  nombre: string;
  email: string;
  actividad: string;
  empresa: string | null;
  isAdmin: boolean;
  emailVerified: boolean;
  suspendedAt: string | null;
  createdAt: string;
  camposResponsable: number;
  ultimaActividad: string | null;
  telefono: string | null;
}

export interface SaUserDetail {
  id: string;
  nombre: string;
  email: string;
  telefono: string | null;
  tieneTelefono: boolean;
  actividad: string;
  empresa: string | null;
  isAdmin: boolean;
  emailVerified: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
  campos: Array<{
    id: string;
    name: string;
    role: string;
    expiresAt: string | null;
    hidden: boolean;
  }>;
  solicitudes: Record<string, number>;
  eventosRecientes: Array<{ type: string; campoName: string | null; createdAt: string }>;
  sesionesActivas: number;
  ultimoIngreso: string | null;
}

export interface SaCampo {
  id: string;
  name: string;
  localidad: string;
  provincia: string | null;
  superficieHa: number;
  responsable: string | null;
  responsableId: string | null;
  miembros: number;
  lluvias: number;
  hidden: boolean;
  moderatedHiddenAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  contactoTelefono: string | null;
}

export interface SaAuditEntry {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
  actorEmail: string | null;
}

export interface SaFlag {
  key: string;
  label: string;
  descripcion: string;
  enabled: boolean;
  default: boolean;
  updatedAt: string | null;
}

export interface SaHealth {
  generadoEn: string;
  api: { ok: boolean; entorno: string; region: string | null; uptimeSeg: number; node: string };
  db: {
    ok: boolean;
    ms: number;
    postgres?: string | null;
    postgis?: string | null;
    error?: string;
  };
  storage: { driver: string; ok: boolean; ms: number; error?: string };
  email: { driver: string; enabled: boolean };
  cron: {
    nombre: string;
    ultimaCorrida: string | null;
    ok: boolean | null;
    atrasado: boolean;
    resultado: Record<string, unknown> | null;
    secretConfigurado: boolean;
  };
  cola: {
    pendientes: number;
    corriendo: number;
    fallidos: number;
    hechos: number;
    pendienteMasViejo: string | null;
    fallidosPorTipo: Array<{ name: string; n: number }>;
  };
  errores: {
    ultimas24h: number;
    ultimos7d: number;
    recientes: Array<{ route: string; method: string; message: string | null; createdAt: string }>;
  };
  deploy: {
    commit: string | null;
    rama: string | null;
    mensaje: string | null;
    autor: string | null;
    url: string | null;
    deploymentId: string | null;
  };
  modos: { demo: boolean; emailsHabilitados: boolean };
}

export const superAdminApi = {
  session: () => api<{ email: string; nombre: string }>('/superadmin/session'),
  unlock: (key: string) =>
    api<{ email: string }>('/superadmin/unlock', { method: 'POST', body: { key } }),
  stats: (periodo: StatsPeriodo) => api<StatsResponse>('/superadmin/stats', { query: { periodo } }),
  users: (q: string, page: number) =>
    api<Paged<SaUser>>('/superadmin/users', { query: { q: q || undefined, page } }),
  user: (id: string) => api<SaUserDetail>(`/superadmin/users/${id}`),
  revealUserPhone: (id: string) =>
    api<{ telefono: string | null }>(`/superadmin/users/${id}/reveal-phone`, { method: 'POST' }),
  suspend: (id: string, motivo: string) =>
    api(`/superadmin/users/${id}/suspend`, { method: 'POST', body: { motivo } }),
  unsuspend: (id: string) => api(`/superadmin/users/${id}/unsuspend`, { method: 'POST' }),
  impersonate: (id: string) => api(`/superadmin/users/${id}/impersonate`, { method: 'POST' }),
  impersonation: () =>
    api<{ viendoComo: string; email: string; operador: string }>('/superadmin/impersonation'),
  exitImpersonation: () => api('/superadmin/impersonate/exit', { method: 'POST' }),
  campos: (q: string, page: number) =>
    api<Paged<SaCampo>>('/superadmin/campos', { query: { q: q || undefined, page } }),
  revealCampoPhone: (id: string) =>
    api<{ telefono: string | null }>(`/superadmin/campos/${id}/reveal-phone`, { method: 'POST' }),
  hideCampo: (id: string, motivo: string) =>
    api(`/superadmin/campos/${id}/hide`, { method: 'POST', body: { motivo } }),
  unhideCampo: (id: string) => api(`/superadmin/campos/${id}/unhide`, { method: 'POST' }),
  audit: (page: number) => api<Paged<SaAuditEntry>>('/superadmin/audit', { query: { page } }),
  flags: () => api<{ items: SaFlag[] }>('/superadmin/flags'),
  setFlag: (key: string, enabled: boolean) =>
    api<{ items: SaFlag[] }>(`/superadmin/flags/${key}`, { method: 'PUT', body: { enabled } }),
  opiniones: (f: { leida?: 'si' | 'no'; tipo?: OpinionTipo; puntaje?: number; page: number }) =>
    api<OpinionesResponse>('/superadmin/opiniones', { query: f }),
  marcarOpinion: (id: string, leida: boolean) =>
    api<{ id: string; leidaAt: string | null }>(`/superadmin/opiniones/${id}`, {
      method: 'PATCH',
      body: { leida },
    }),
  resetDemo: () => api('/superadmin/demo/reset', { method: 'POST' }),
  health: () => api<SaHealth>('/superadmin/health'),
};

/** URL del CSV (la descarga la hace el navegador con la cookie de sesión). */
export const exportUrl = (kind: ExportKind) => `${API_BASE}/superadmin/export/${kind}.csv`;

/** Al cambiar de cuenta se borra lo offline y se recarga la app entera (como en el modo demo). */
export async function reloadAs(path: string) {
  await clearOfflineData().catch(() => undefined);
  window.location.assign(path);
}
