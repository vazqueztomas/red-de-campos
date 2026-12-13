'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { paths } from '@/lib/routes';
import { reloadAs, superAdminApi } from './client';

/** Franja fija mientras el super admin "ve como" otra persona (sesión de solo lectura). */
export function ImpersonationBanner() {
  const t = useTranslations('superadmin.banner');
  const { status, user } = useAuth();
  const readOnly = status === 'authenticated' && user?.readOnly === true;
  const [busy, setBusy] = useState(false);
  const [nombre, setNombre] = useState<string | null>(null);

  useEffect(() => {
    if (!readOnly) return;
    superAdminApi
      .impersonation()
      .then((r) => setNombre(r.viendoComo))
      .catch(() => setNombre(null));
  }, [readOnly]);

  if (!readOnly || !user) return null;
  const exit = async () => {
    setBusy(true);
    try {
      await superAdminApi.exitImpersonation();
    } finally {
      await reloadAs(paths.superadminUsuario(user.id));
    }
  };
  return (
    <div
      role="status"
      data-testid="impersonation-banner"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b-2 border-peligro bg-aviso px-4 py-2 text-sm font-semibold text-aviso-tinta"
    >
      <span>{t('text', { nombre: nombre ?? user.nombre })}</span>
      <button type="button" className="underline" disabled={busy} onClick={() => void exit()}>
        {t('exit')}
      </button>
    </div>
  );
}
