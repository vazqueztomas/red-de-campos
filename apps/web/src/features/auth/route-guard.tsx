'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { matchRoute, paths } from '@/lib/routes';
import { useAuth } from './auth-provider';
import { decideAccess } from './guard';

export function RouteGuard({ children }: { children: React.ReactNode }) {
  const t = useTranslations('common');
  const pathname = usePathname();
  const router = useRouter();
  const { status, user } = useAuth();
  const access = matchRoute(pathname)?.def.access;
  const decision = decideAccess(access, status, user);

  useEffect(() => {
    if (decision === 'login') router.replace(paths.login(pathname));
  }, [decision, pathname, router]);

  if (decision === 'allow') return <>{children}</>;
  if (decision === 'forbidden') return <p className="p-6">{t('forbidden')}</p>;
  return (
    <p className="p-6" role="status">
      {t('loading')}
    </p>
  );
}
