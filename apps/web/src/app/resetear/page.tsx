import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Pantalla, Tarjeta } from '@/components/layout/pantalla';
import { ResetForm } from '@/features/auth/reset-form';

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <Pantalla titulo={t('reset.title')} marca>
      <Tarjeta>
        <Suspense>
          <ResetForm />
        </Suspense>
      </Tarjeta>
    </Pantalla>
  );
}
