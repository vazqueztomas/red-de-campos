'use client';

import type { AdminAreaDto } from '@campos/shared/geo';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** Por ahora solo Argentina tiene provincias y partidos cargados. */
const PAIS = 'AR';

export function useProvincias() {
  const [items, setItems] = useState<AdminAreaDto[]>([]);
  useEffect(() => {
    let alive = true;
    api<{ items: AdminAreaDto[] }>('/admin-areas', { query: { country: PAIS, level: 1 } })
      .then((r) => alive && setItems(r.items))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return items;
}

export function usePartidos(area1Id: string) {
  const [items, setItems] = useState<AdminAreaDto[]>([]);
  useEffect(() => {
    if (!area1Id) {
      setItems([]);
      return;
    }
    let alive = true;
    api<{ items: AdminAreaDto[] }>('/admin-areas', {
      query: { country: PAIS, level: 2, parent: area1Id },
    })
      .then((r) => alive && setItems(r.items))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [area1Id]);
  return items;
}
