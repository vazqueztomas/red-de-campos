'use client';

import { useTranslations } from 'next-intl';
import { useAuth } from './auth-provider';
import { ResendButton } from './resend-button';

/** Aviso persistente mientras la cuenta no tenga el email verificado (`GET /me` → `emailVerified`). */
export function EmailVerificationBanner() {
  const t = useTranslations('auth.banner');
  const { status, user } = useAuth();
  if (status !== 'authenticated' || !user || user.emailVerified !== false) return null;
  return (
    <div
      role="status"
      data-testid="verify-banner"
      className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
    >
      <span>{t('text')}</span>
      <ResendButton ns="banner" />
    </div>
  );
}
