import type {
  CompararCamposResponse,
  CompararLotesResponse,
  CompararResponse,
} from '@campos/shared/comparar';
import { api } from '@/lib/api';

export function fetchComparar(campoId: string, campanas: string[], signal?: AbortSignal) {
  return api<CompararResponse>(`/campos/${campoId}/comparar`, {
    query: { campanas: campanas.length ? campanas.join(',') : undefined },
    signal,
  });
}

export function fetchCompararLotes(
  campoId: string,
  ids: string[],
  campana: string | undefined,
  signal?: AbortSignal,
) {
  return api<CompararLotesResponse>(`/campos/${campoId}/comparar/lotes`, {
    query: { ids: ids.length ? ids.join(',') : undefined, campana },
    signal,
  });
}

export function fetchCompararCampos(
  ids: string[],
  campana: string | undefined,
  signal?: AbortSignal,
) {
  return api<CompararCamposResponse>('/me/comparar-campos', {
    query: { ids: ids.length ? ids.join(',') : undefined, campana },
    signal,
  });
}
