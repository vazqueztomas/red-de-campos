import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { RegisterForm } from '@/features/auth/register-form';

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="mb-4 text-2xl font-semibold">{t('register.title')}</h1>
      <Suspense>
        <RegisterForm />
      </Suspense>
    </main>
  );
}
