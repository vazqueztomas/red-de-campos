'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { paths } from '@/lib/routes';

/** Nombre corto de la pantalla actual, para saber desde dónde llegó la opinión. */
export function pantallaDe(pathname: string): string {
  if (pathname === '/') return 'inicio';
  const seg = pathname.split('/').filter(Boolean)[0] ?? 'inicio';
  return seg.replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'inicio';
}

/** Enlace "Opiniones" para menús y pies. */
export function OpinionLink({ className }: { className?: string }) {
  const t = useTranslations('opiniones');
  const pathname = usePathname();
  return (
    <Link
      href={paths.opiniones(pantallaDe(pathname))}
      className={className}
      data-testid="opiniones-link"
    >
      {t('link')}
    </Link>
  );
}
