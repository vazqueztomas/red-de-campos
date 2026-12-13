'use client';

import { type Ficha, FichaSchema } from '@campos/shared/ficha';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api';

export type FichaStatus = 'loading' | 'ready' | 'error';

export interface UseFicha {
  ficha: Ficha | null;
  status: FichaStatus;
  error: ApiError | null;
  /** true si los datos vienen de la caché offline (hoy siempre false: lo completa E1). */
  fromCache: boolean;
  /** Momento en que se guardó la copia en caché (null si viene de la red). */
  savedAt: string | null;
  refresh: () => Promise<void>;
}

/**
 * Carga la ficha completa de un campo. Punto de enganche para el modo offline (E1): hoy hace
 * fetch directo a `GET /v1/campos/:id/ficha`; la firma del retorno es el contrato estable.
 */
export function useFicha(campoId: string): UseFicha {
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [status, setStatus] = useState<FichaStatus>('loading');
  const [error, setError] = useState<ApiError | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const data = await api<Ficha>(`/campos/${campoId}/ficha`, { schema: FichaSchema });
      if (!alive.current) return;
      setFicha(data);
      setError(null);
      setStatus('ready');
    } catch (e) {
      if (!alive.current) return;
      setError(e instanceof ApiError ? e : new ApiError(0, 'unknown_error', 'Error'));
      setStatus('error');
    }
  }, [campoId]);

  useEffect(() => {
    alive.current = true;
    setStatus('loading');
    setFicha(null);
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  return { ficha, status, error, fromCache: false, savedAt: null, refresh: load };
}
