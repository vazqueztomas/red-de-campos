/**
 * Última pantalla de inicio cargada con éxito, para mostrarla sin señal ("lo último guardado").
 * Se borra con `clearOfflineData` (logout o 401), como el resto de los datos locales.
 */
const KEY = 'campos:home';

export interface HomeCache<T> {
  savedAt: string;
  data: T;
}

export function readCachedHome<T>(): HomeCache<T> | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as HomeCache<T>) : null;
  } catch {
    return null;
  }
}

export function writeCachedHome(data: unknown, now = new Date()): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ savedAt: now.toISOString(), data }));
  } catch {
    // sin storage (modo privado, cuota): solo se pierde la copia
  }
}

export function clearCachedHome(): void {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // idem
  }
}
