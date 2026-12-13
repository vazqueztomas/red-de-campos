'use client';

import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import type { MarcadorTextos } from './marcador-campo';

export function useMarcadorTextos(): MarcadorTextos {
  const t = useTranslations('common.map.marcador');
  return useMemo(
    () => ({
      exacto: (nombre: string) => t('exacto', { nombre }),
      aprox: (nombre: string) => t('aprox', { nombre }),
    }),
    [t],
  );
}
