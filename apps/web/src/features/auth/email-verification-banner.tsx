'use client';

import { useTranslations } from 'next-intl';
import { useEmailEnabled } from '@/lib/app-config';
import { useAuth } from './auth-provider';
import { ResendButton } from './resend-button';

/** Aviso persistente mientras la cuenta no tenga el email verificado (`GET /me` → `emailVerified`). */
export function EmailVerificationBanner() {
  const t = useTranslations('auth.banner');
  const { status, user } = useAuth();
  const emailEnabled = useEmailEnabled();
  // Sin email (MVP) no hay cómo verificar: no se pide.
  if (!emailEnabled || status !== 'authenticated' || !user || user.emailVerified !== false)
    return null;
  return (
    <div
      role="status"
      data-testid="verify-banner"
      className="flex flex-wrap items-center gap-2 border-b border-aviso-borde bg-aviso px-4 py-2 text-sm text-aviso-tinta"
    >
      <span>{t('text')}</span>
      <ResendButton ns="banner" />
    </div>
  );
}
