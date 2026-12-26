'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Pantalla, Tarjeta } from '@/components/layout/pantalla';
import { OpinionForm } from './opinion-form';

export function OpinionScreen() {
  const t = useTranslations('opiniones');
  const desde = useSearchParams().get('desde');
  const pantalla = desde && /^[a-z0-9_/-]{1,40}$/.test(desde) ? desde : undefined;
  return (
    <Pantalla titulo={t('titulo')} intro={t('intro')} marca data-testid="opiniones">
      <Tarjeta>
        <OpinionForm pantalla={pantalla} />
      </Tarjeta>
    </Pantalla>
  );
}
