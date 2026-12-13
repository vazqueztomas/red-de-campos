'use client';

import { isDemoEmail } from '@campos/shared/demo';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { paths } from '@/lib/routes';
import { demoApi, reloadAs } from './client';

/** Franja fija mientras la sesión es de una cuenta demo. */
export function DemoBanner() {
  const t = useTranslations('demo.banner');
  const { status, user } = useAuth();
  const [busy, setBusy] = useState(false);
  if (status !== 'authenticated' || !user || !isDemoEmail(user.email)) return null;

  const exit = async () => {
    setBusy(true);
    try {
      await demoApi.exit();
    } finally {
      await reloadAs(paths.demo());
    }
  };

  return (
    <div
      role="status"
      data-testid="demo-banner"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b-2 border-paja bg-tinta-2 px-4 py-2 text-sm font-semibold text-fondo"
    >
      <span>{t('text', { nombre: user.nombre })}</span>
      <Link href={paths.demo()} className="underline">
        {t('switch')}
      </Link>
      <button type="button" className="underline" disabled={busy} onClick={() => void exit()}>
        {t('exit')}
      </button>
    </div>
  );
}
