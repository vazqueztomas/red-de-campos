'use client';

import { useTranslations } from 'next-intl';
import { useAuth } from '@/features/auth/auth-provider';
import { HomeScreen } from '@/features/home/home-screen';

/**
 * `/` con cookie de sesión: mientras se confirma con `/me` se muestra "Cargando"; con sesión va
 * el inicio de siempre y, si la cookie ya no sirve (vencida), la landing.
 */
export function HomeGate({ landing }: { landing: React.ReactNode }) {
  const t = useTranslations('common');
  const { status } = useAuth();
  if (status === 'authenticated') return <HomeScreen />;
  if (status === 'anonymous') return <>{landing}</>;
  return (
    <p className="p-6" role="status">
      {t('loading')}
    </p>
  );
}
