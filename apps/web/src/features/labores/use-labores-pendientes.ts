'use client';

import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import type { LaborPendiente } from '@/lib/offline/db';
import { listLaboresPendientes } from '@/lib/offline/labores';

/** Labores guardadas en el celular sin enviar, en vivo y entre pestañas. */
export function useLaboresPendientes(campoId?: string): LaborPendiente[] {
  const [items, setItems] = useState<LaborPendiente[]>([]);
  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;
    const sub = liveQuery(() => listLaboresPendientes(campoId)).subscribe({
      next: setItems,
      error: () => {},
    });
    return () => sub.unsubscribe();
  }, [campoId]);
  return items;
}
