import type { LaboresResponse } from '@campos/shared/labores';
import { api } from '@/lib/api';

export function fetchLabores(campoId: string, campana?: string, signal?: AbortSignal) {
  return api<LaboresResponse>(`/campos/${campoId}/labores`, { query: { campana }, signal });
}

export function borrarLabor(campoId: string, laborId: string) {
  return api<void>(`/campos/${campoId}/labores/${laborId}`, { method: 'DELETE' });
}
