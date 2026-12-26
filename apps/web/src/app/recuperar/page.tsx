import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Pantalla, Tarjeta } from '@/components/layout/pantalla';
import { ForgotForm } from '@/features/auth/forgot-form';

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <Pantalla titulo={t('forgot.title')} marca>
      <Tarjeta>
        <Suspense>
          <ForgotForm />
        </Suspense>
      </Tarjeta>
    </Pantalla>
  );
}
