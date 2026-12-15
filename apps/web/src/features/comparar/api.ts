import type { CompararResponse } from '@campos/shared/comparar';
import { api } from '@/lib/api';

export function fetchComparar(campoId: string, campanas: string[], signal?: AbortSignal) {
  return api<CompararResponse>(`/campos/${campoId}/comparar`, {
    query: { campanas: campanas.length ? campanas.join(',') : undefined },
    signal,
  });
}
