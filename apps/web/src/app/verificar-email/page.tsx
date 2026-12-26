import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Pantalla, Tarjeta } from '@/components/layout/pantalla';
import { VerifyEmailView } from '@/features/auth/verify-email-view';

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <Pantalla titulo={t('verify.title')} marca>
      <Tarjeta>
        <Suspense>
          <VerifyEmailView />
        </Suspense>
      </Tarjeta>
    </Pantalla>
  );
}
