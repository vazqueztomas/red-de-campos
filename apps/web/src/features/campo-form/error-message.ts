import { ApiError } from '@/lib/api';

/** Clave de `campo.crear.errores.*` para un error de la API. */
export function errorKey(e: unknown): string {
  if (e instanceof ApiError) {
    if (
      [
        'invalid_country',
        'location_out_of_country',
        'invalid_area',
        'validation_error',
        'network_error',
      ].includes(e.code)
    ) {
      return e.code;
    }
  }
  return 'generico';
}
