'use client';

import { type Ficha, FichaSchema } from '@campos/shared/ficha';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';
import { borrarFicha, guardarFicha, leerFicha, tocarFicha } from '@/lib/offline/fichas';

export type FichaStatus = 'loading' | 'ready' | 'error';

export interface UseFicha {
  ficha: Ficha | null;
  status: FichaStatus;
  error: ApiError | null;
  /** true si lo que se muestra es la copia local (todavía sin confirmar con el servidor). */
  fromCache: boolean;
  /** ISO: cuándo se guardó la copia mostrada (null si viene de la red o ya se revalidó). */
  savedAt: string | null;
  refresh: () => Promise<void>;
}

/**
 * Carga la ficha completa de un campo con stale-while-revalidate (9.2): muestra al instante la
 * copia de IndexedDB y revalida con `If-None-Match`. 304 → la copia sigue vigente; 200 → se
 * reemplaza; sin red o error del servidor → queda la copia; 403/404 → se borra la copia local;
 * 401 → se borra todo lo local (sesión vencida).
 */
export function useFicha(campoId: string): UseFicha {
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [status, setStatus] = useState<FichaStatus>('loading');
  const [error, setError] = useState<ApiError | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const alive = useRef(true);
  /** Etag de la copia mostrada (o null si no hay). */
  const etagRef = useRef<string | null>(null);
  const hasCopy = useRef(false);
  /** Última vez que la copia mostrada se confirmó/guardó (para el banner offline). */
  const lastOk = useRef<string | null>(null);

  const revalidate = useCallback(async () => {
    let etag: string | null = null;
    try {
      const headers: Record<string, string> = {};
      if (hasCopy.current && etagRef.current) headers['If-None-Match'] = etagRef.current;
      const data = await api<Ficha>(`/campos/${campoId}/ficha`, {
        schema: FichaSchema,
        headers,
        onResponse: (res) => {
          etag = res.headers.get('ETag');
        },
      });
      await guardarFicha(campoId, data, etag);
      if (!alive.current) return;
      etagRef.current = etag;
      hasCopy.current = true;
      lastOk.current = new Date().toISOString();
      setFicha(data);
      setError(null);
      setFromCache(false);
      setSavedAt(null);
      setStatus('ready');
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, 'unknown_error', 'Error');
      if (err.status === 304 && hasCopy.current) {
        await tocarFicha(campoId);
        lastOk.current = new Date().toISOString();
        if (!alive.current) return;
        setFromCache(false);
        setSavedAt(null);
        setError(null);
        setStatus('ready');
        return;
      }
      if (err.status === 403 || err.status === 404) {
        await borrarFicha(campoId);
      } else if (err.status === 401) {
        await clearOfflineData().catch(() => undefined);
      } else if (hasCopy.current) {
        // Sin conexión o error del servidor: se conserva la copia (el banner avisa).
        if (alive.current) {
          setFromCache(true);
          setSavedAt(lastOk.current);
        }
        return;
      }
      if (!alive.current) return;
      hasCopy.current = false;
      etagRef.current = null;
      setFicha(null);
      setSavedAt(null);
      setFromCache(false);
      setError(err);
      setStatus('error');
    }
  }, [campoId]);

  useEffect(() => {
    alive.current = true;
    hasCopy.current = false;
    etagRef.current = null;
    lastOk.current = null;
    setStatus('loading');
    setFicha(null);
    setError(null);
    setFromCache(false);
    setSavedAt(null);
    void (async () => {
      const cached = await leerFicha(campoId);
      if (!alive.current) return;
      const parsed = cached ? FichaSchema.safeParse(cached.data) : null;
      if (cached && parsed?.success) {
        hasCopy.current = true;
        etagRef.current = cached.etag;
        lastOk.current = cached.savedAt;
        setFicha(parsed.data);
        setFromCache(true);
        setSavedAt(cached.savedAt);
        setStatus('ready');
      } else if (cached) {
        await borrarFicha(campoId); // copia de un esquema viejo
      }
      await revalidate();
    })();
    return () => {
      alive.current = false;
    };
  }, [campoId, revalidate]);

  // La ficha mostrada es la copia hasta que se confirme: `fromCache` arranca true con la copia y
  // pasa a false con 200/304. Offline queda true.
  return {
    ficha,
    status,
    error,
    fromCache,
    savedAt: fromCache ? savedAt : null,
    refresh: revalidate,
  };
}
