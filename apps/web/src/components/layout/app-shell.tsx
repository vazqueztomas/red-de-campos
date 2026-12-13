'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/features/auth/auth-provider';
import { EmailVerificationBanner } from '@/features/auth/email-verification-banner';
import { NotificationBell } from '@/features/notificaciones/bell';
import { OutboxIndicator } from '@/features/outbox/outbox-indicator';
import { api } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';
import { paths } from '@/lib/routes';

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('common');
  const { status, clear } = useAuth();
  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // sin conexión: igual se cierra la sesión local
    }
    await clearOfflineData().catch(() => undefined);
    clear();
    window.location.assign(paths.home());
  };
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <Link href={paths.home()} className="font-semibold">
          {t('appName')}
        </Link>
        <nav className="flex gap-4 text-sm">
          <Link href={paths.buscar()}>{t('nav.search')}</Link>
          <NotificationBell />
          {status === 'authenticated' && (
            <button type="button" onClick={() => void logout()} data-testid="logout">
              {t('nav.logout')}
            </button>
          )}
          {status === 'anonymous' && <Link href={paths.login()}>{t('nav.login')}</Link>}
        </nav>
      </header>
      <EmailVerificationBanner />
      <OutboxIndicator />
      <div className="flex-1">{children}</div>
    </div>
  );
}
