'use client';

import { useTranslations } from 'next-intl';

const pad = (n: number) => String(n).padStart(2, '0');

/** "dd/mm hh:mm" en hora local. */
export function formatSavedAt(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function OfflineBanner({ savedAt }: { savedAt: string | null }) {
  const t = useTranslations('campo.completa');
  const fecha = savedAt ? formatSavedAt(savedAt) : null;
  return (
    <p
      role="status"
      data-testid="banner-sin-conexion"
      className="rounded border border-aviso-borde bg-aviso px-3 py-2 text-sm text-aviso-tinta"
    >
      {fecha ? t('sinConexion', { fecha }) : t('sinConexionSinFecha')}
    </p>
  );
}
