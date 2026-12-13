import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';

/** Traduce un error de la API al mensaje de `auth.errors.*` (cae en `unknown_error`). */
export function useAuthError() {
  const t = useTranslations('auth.errors');
  return (e: unknown): string => {
    const code = e instanceof ApiError ? e.code : 'unknown_error';
    return t.has(code) ? t(code) : t('unknown_error');
  };
}
