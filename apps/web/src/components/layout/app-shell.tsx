'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BetaBadge } from '@/components/brand/beta-badge';
import { LogoSimbolo } from '@/components/brand/logo';
import { useAuth } from '@/features/auth/auth-provider';
import { EmailVerificationBanner } from '@/features/auth/email-verification-banner';
import { DemoBanner } from '@/features/demo/demo-banner';
import { NotificationBell } from '@/features/notificaciones/bell';
import { OpinionLink } from '@/features/opiniones/opinion-link';
import { OpinionesSync } from '@/features/opiniones/opiniones-sync';
import { OutboxIndicator } from '@/features/outbox/outbox-indicator';
import { ImpersonationBanner } from '@/features/superadmin/impersonation-banner';
import { api } from '@/lib/api';
import { clearOfflineData } from '@/lib/offline';
import { paths } from '@/lib/routes';
import { APP_VERSION } from '@/lib/version';

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('common');
  const { status, clear } = useAuth();
  const pathname = usePathname();
  // En `/` sin sesión la landing trae su propio encabezado.
  const landing = pathname === paths.home() && status !== 'authenticated';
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
      {!landing && (
        <header className="flex items-center justify-between gap-3 bg-tinta px-4 py-1 text-fondo">
          <Link
            href={paths.home()}
            className="flex min-h-14 items-center gap-2 font-display text-lg font-extrabold tracking-tight"
          >
            <LogoSimbolo className="size-7 shrink-0 text-paja" />
            <span className="max-[420px]:sr-only">{t('appName')}</span>
            <BetaBadge tono="oscuro" />
          </Link>
          <nav className="flex items-center gap-1 text-sm font-semibold [&>a]:flex [&>a]:min-h-14 [&>a]:items-center [&>a]:px-2 [&>button]:min-h-14 [&>button]:whitespace-nowrap [&>button]:px-2">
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
      )}
      <DemoBanner />
      <ImpersonationBanner />
      <EmailVerificationBanner />
      <OutboxIndicator />
      <OpinionesSync />
      <div className="flex-1">{children}</div>
      {!landing && (
        <footer className="px-4 py-3 text-center text-xs text-tinta/70">
          <OpinionLink className="inline-flex min-h-11 items-center underline" />
          <p data-testid="app-version">{t('beta.version', { version: APP_VERSION })}</p>
          <p>{t('beta.aviso')}</p>
        </footer>
      )}
    </div>
  );
}
