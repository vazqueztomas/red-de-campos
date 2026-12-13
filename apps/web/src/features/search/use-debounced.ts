import { useEffect, useState } from 'react';

export const SEARCH_DEBOUNCE_MS = 300;

/** Devuelve `value` recién después de `delay` ms sin cambios. */
export function useDebounced<T>(value: T, delay = SEARCH_DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
