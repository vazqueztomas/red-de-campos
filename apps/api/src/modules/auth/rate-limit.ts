import type { Clock } from '../../clock';
import { AppError } from '../../http/errors';

export interface RateLimiter {
  /** Cuenta un intento para `key`; tira 429 `rate_limited` si supera el máximo de la ventana. */
  hit(key: string): void;
}

/** Ventana fija en memoria, con el reloj inyectado. Un limiter por ruta y por instancia de app. */
export function createRateLimiter(
  clock: Clock,
  opts: { max: number; windowMs: number },
): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return {
    hit(key) {
      const now = clock.now().getTime();
      if (buckets.size > 10_000) {
        for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
      }
      let b = buckets.get(key);
      if (!b || b.resetAt <= now) {
        b = { count: 0, resetAt: now + opts.windowMs };
        buckets.set(key, b);
      }
      b.count++;
      if (b.count > opts.max) {
        throw new AppError('rate_limited', 429, 'Demasiados intentos, probá más tarde');
      }
    },
  };
}
