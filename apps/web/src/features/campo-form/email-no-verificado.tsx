'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ROUTES } from '@/lib/routes';

/** Aviso para quien intenta crear un campo sin email verificado (403 `email_not_verified`). */
export function EmailNoVerificado() {
  const t = useTranslations('campo.crear.emailNoVerificado');
  return (
    <div
      role="alert"
      data-testid="email-no-verificado"
      className="rounded border border-aviso-borde bg-aviso p-4 text-aviso-tinta"
    >
      <p className="font-semibold">{t('titulo')}</p>
      <p className="mt-1 text-sm">{t('cuerpo')}</p>
      <Link href={ROUTES.verificarEmail.pattern} className="mt-2 inline-block underline">
        {t('link')}
      </Link>
    </div>
  );
}
