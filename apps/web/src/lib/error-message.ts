import { ApiError } from './api';

type Translate = ((key: string) => string) & { has: (key: string) => boolean };

/**
 * Mensaje para un error de la API: usa `<prefix>.<code>` si existe en los textos;
 * si no, el `message` del servidor y, al final, un genérico.
 */
export function errorMessage(t: Translate, prefix: string, err: unknown, fallbackKey: string) {
  if (err instanceof ApiError) {
    const key = `${prefix}.${err.code}`;
    if (t.has(key)) return t(key);
    if (err.code === 'network_error') return err.message;
    if (err.message) return err.message;
  }
  return t(fallbackKey);
}
