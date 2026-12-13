/**
 * Último `GET /me` exitoso, para poder abrir la app sin conexión con la sesión que ya había
 * (sin esto, un arranque offline caía en "anónimo" y el guard mandaba al login, aunque la ficha
 * estuviera guardada). Se borra con `clearOfflineData` (logout o 401).
 */
const KEY = 'campos:me';

export function readCachedMe<T>(): T | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeCachedMe(user: unknown): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(user));
  } catch {
    // sin storage (modo privado, cuota): solo se pierde el arranque offline
  }
}

export function clearCachedMe(): void {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // idem
  }
}
