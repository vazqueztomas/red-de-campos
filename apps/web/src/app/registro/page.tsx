import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { Pantalla, Tarjeta } from '@/components/layout/pantalla';
import { RegisterForm } from '@/features/auth/register-form';

export const metadata: Metadata = {
  title: 'Crear cuenta',
  description:
    'Creá tu cuenta gratis en Tranquera: cargá los datos de tu campo o pedí acceso para consultarlos.',
  alternates: { canonical: '/registro' },
};

export default async function Page() {
  const t = await getTranslations('auth');
  return (
    <Pantalla titulo={t('register.title')} marca>
      <Tarjeta>
        <Suspense>
          <RegisterForm />
        </Suspense>
      </Tarjeta>
    </Pantalla>
  );
}
