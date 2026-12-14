import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { LoginForm } from '@/features/auth/login-form';

export const metadata: Metadata = {
  title: 'Ingresar',
  description: 'Ingresá a Tranquera para ver y cargar los datos de tus campos.',
  alternates: { canonical: '/login' },
};

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="mb-4 text-2xl font-semibold">{t('login.title')}</h1>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
