'use client';

import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import type { VisitaPendiente } from '@/lib/offline/db';
import { listVisitasPendientes } from '@/lib/offline/visitas';

/** Visitas guardadas en el celular sin enviar, en vivo y entre pestañas. */
export function useVisitasPendientes(campoId?: string): VisitaPendiente[] {
  const [items, setItems] = useState<VisitaPendiente[]>([]);
  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;
    const sub = liveQuery(() => listVisitasPendientes(campoId)).subscribe({
      next: setItems,
      error: () => {},
    });
    return () => sub.unsubscribe();
  }, [campoId]);
  return items;
}
