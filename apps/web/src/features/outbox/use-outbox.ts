'use client';

import { liveQuery } from 'dexie';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { OutboxItem } from '@/lib/offline/db';
import { isAuthBlocked, listOutbox, subscribeAuthBlocked } from '@/lib/offline/outbox';

/** Items de la outbox (opcionalmente de un campo), actualizados en vivo y entre pestañas. */
export function useOutbox(campoId?: string): OutboxItem[] {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;
    const sub = liveQuery(() => listOutbox(campoId)).subscribe({
      next: setItems,
      error: () => {},
    });
    return () => sub.unsubscribe();
  }, [campoId]);
  return items;
}

export function useAuthBlocked(): boolean {
  return useSyncExternalStore(subscribeAuthBlocked, isAuthBlocked, () => false);
}
