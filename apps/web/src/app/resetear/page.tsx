import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ResetForm } from '@/features/auth/reset-form';

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="mb-4 text-2xl font-semibold">{t('reset.title')}</h1>
      <Suspense>
        <ResetForm />
      </Suspense>
    </main>
  );
}
