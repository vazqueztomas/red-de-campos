import type { CampoAccess, FullCampo, PublicCampo } from '@campos/shared/campos';
import type { CreateReporteInput } from '@campos/shared/moderation';
import { api } from '@/lib/api';

/** `GET /v1/campos/:id` sin acceso: ficha pública + estado (`pendingRequestId` si la API lo informa). */
export type CampoPublicoResponse = PublicCampo & {
  access: 'none' | 'pending';
  pendingRequestId?: string;
};
export type CampoCompletoResponse = FullCampo & {
  access: Exclude<CampoAccess, 'none' | 'pending'>;
};
export type CampoResponse = CampoPublicoResponse | CampoCompletoResponse;

export const fetchCampo = (id: string) => api<CampoResponse>(`/campos/${id}`);

export interface MiCampo {
  id: string;
  role: 'responsable' | 'editor' | 'lector';
  expiresAt: string | null;
}
export const fetchMisCampos = () => api<{ items: MiCampo[] }>('/me/campos');

export interface AccessRequestRow {
  id: string;
  campoId: string;
  status: string;
}
export const createAccessRequest = (campoId: string, message?: string) =>
  api<AccessRequestRow>(`/campos/${campoId}/access-requests`, {
    method: 'POST',
    body: message ? { message } : {},
  });

export const cancelAccessRequest = (requestId: string) =>
  api<{ id: string; status: 'cancelled' }>(`/access-requests/${requestId}`, { method: 'DELETE' });

export const createReporte = (campoId: string, input: CreateReporteInput) =>
  api(`/campos/${campoId}/reportes`, { method: 'POST', body: input });

export interface PreviewByToken {
  solicitante: { nombre: string; actividad: string | null; empresa: string | null };
  campo: { id: string; name: string };
  message: string | null;
  expiresAt: string;
}
export const previewByToken = (token: string) =>
  api<PreviewByToken>('/access-requests/preview-by-token', { method: 'POST', body: { token } });

export interface DecideResult {
  id: string;
  status: 'approved' | 'rejected';
  role?: 'lector' | 'editor';
  expiresAt?: string | null;
}
export const decideByToken = (
  token: string,
  decision: 'approve' | 'reject',
  expiresInDays?: number | null,
) =>
  api<DecideResult>('/access-requests/decide-by-token', {
    method: 'POST',
    body: { token, decision, ...(expiresInDays !== undefined ? { expiresInDays } : {}) },
  });

/** Id de la solicitud pendiente, guardado al crearla (la ficha no lo devuelve todavía). */
const key = (campoId: string) => `campos:pendingRequest:${campoId}`;
export const pendingStore = {
  get: (campoId: string): string | null => {
    try {
      return window.localStorage.getItem(key(campoId));
    } catch {
      return null;
    }
  },
  set: (campoId: string, requestId: string) => {
    try {
      window.localStorage.setItem(key(campoId), requestId);
    } catch {}
  },
  clear: (campoId: string) => {
    try {
      window.localStorage.removeItem(key(campoId));
    } catch {}
  },
};

export const EXTENSION_WINDOW_MS = 7 * 24 * 3600 * 1000;
/** ¿El acceso vence en 7 días o menos (ventana en la que la API admite pedir extensión)? */
export function vencePronto(expiresAt: string | null, now = Date.now()): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() - now <= EXTENSION_WINDOW_MS;
}
