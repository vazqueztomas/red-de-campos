import type { InsumoInput, MovimientoInput, StockResponse } from '@campos/shared/stock';
import { api } from '@/lib/api';

export function fetchStock(campoId: string, signal?: AbortSignal) {
  return api<StockResponse>(`/campos/${campoId}/stock`, { signal });
}

export function guardarInsumo(campoId: string, id: string, body: InsumoInput) {
  return api<{ id: string }>(`/campos/${campoId}/stock/insumos/${id}`, { method: 'PUT', body });
}

export function borrarInsumo(campoId: string, id: string) {
  return api<void>(`/campos/${campoId}/stock/insumos/${id}`, { method: 'DELETE' });
}

export function guardarMovimiento(campoId: string, id: string, body: MovimientoInput) {
  return api<{ id: string; saldo: number }>(`/campos/${campoId}/stock/movimientos/${id}`, {
    method: 'PUT',
    body,
  });
}

export function borrarMovimiento(campoId: string, id: string) {
  return api<void>(`/campos/${campoId}/stock/movimientos/${id}`, { method: 'DELETE' });
}
