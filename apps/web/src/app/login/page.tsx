import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Pantalla, Tarjeta } from '@/components/layout/pantalla';
import { LoginForm } from '@/features/auth/login-form';

export const metadata: Metadata = {
  title: 'Ingresar',
  description: 'Ingresá a Tranquera para ver y cargar los datos de tus campos.',
  alternates: { canonical: '/login' },
};

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <Pantalla titulo={t('login.title')} marca>
      <Tarjeta>
        <Suspense>
          <LoginForm />
        </Suspense>
      </Tarjeta>
    </Pantalla>
  );
}
