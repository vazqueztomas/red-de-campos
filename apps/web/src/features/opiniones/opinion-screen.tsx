'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { OpinionForm } from './opinion-form';

export function OpinionScreen() {
  const t = useTranslations('opiniones');
  const desde = useSearchParams().get('desde');
  const pantalla = desde && /^[a-z0-9_/-]{1,40}$/.test(desde) ? desde : undefined;
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-4" data-testid="opiniones">
      <h1 className="font-display text-2xl font-extrabold">{t('titulo')}</h1>
      <p>{t('intro')}</p>
      <OpinionForm pantalla={pantalla} />
    </main>
  );
}
