import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';

/** Texto en es-AR para un error de la API (por `code`), con respaldo genérico. */
export function useErrorText() {
  const t = useTranslations('acceso.errors');
  return (e: unknown): string => {
    const code = e instanceof ApiError ? e.code : 'unknown_error';
    return t.has(code) ? t(code) : t('unknown_error');
  };
}
