import { sql } from 'drizzle-orm';
import type { Clock } from '../../clock';
import type { Db } from '../../db/client';
import { AppError } from '../../http/errors';

export interface RateLimiter {
  /** Cuenta un intento para `key`; tira 429 `rate_limited` si supera el máximo de la ventana. */
  hit(key: string): Promise<void>;
}

export interface RateLimiterOptions {
  /** Prefijo de la clave en `rate_limits`; único por limiter (p. ej. 'login'). */
  name: string;
  max: number;
  windowMs: number;
  /** Mensaje del 429; por defecto uno genérico. */
  message?: string;
}

/** Probabilidad de que un `hit` limpie filas vencidas (barato y poco frecuente). */
const CLEANUP_PROBABILITY = 0.01;
/** Máximo de filas vencidas que borra cada limpieza. */
const CLEANUP_BATCH = 500;

/**
 * Ventana fija guardada en la tabla `rate_limits`, compartida entre todas las instancias
 * de la API (en Vercel cada invocación puede caer en una instancia distinta).
 * Un único INSERT ... ON CONFLICT hace el conteo atómico; la hora sale del reloj inyectado.
 */
export function createRateLimiter(
  deps: { db: Db; clock: Clock },
  opts: RateLimiterOptions,
): RateLimiter {
  const message = opts.message ?? 'Demasiados intentos, probá más tarde';
  return {
    async hit(key) {
      const nowDate = deps.clock.now();
      const now = nowDate.toISOString();
      const resetAt = new Date(nowDate.getTime() + opts.windowMs).toISOString();
      const fullKey = `${opts.name}:${key}`;
      const { rows } = await deps.db.execute<{ count: number }>(sql`
        INSERT INTO rate_limits (key, count, reset_at)
        VALUES (${fullKey}, 1, ${resetAt}::timestamptz)
        ON CONFLICT (key) DO UPDATE SET
          count = CASE WHEN rate_limits.reset_at <= ${now}::timestamptz
            THEN 1 ELSE rate_limits.count + 1 END,
          reset_at = CASE WHEN rate_limits.reset_at <= ${now}::timestamptz
            THEN excluded.reset_at ELSE rate_limits.reset_at END
        RETURNING count
      `);
      if (Math.random() < CLEANUP_PROBABILITY) {
        // Limpieza oportunista y acotada; si falla no afecta al pedido.
        await deps.db
          .execute(sql`
            DELETE FROM rate_limits WHERE key IN (
              SELECT key FROM rate_limits WHERE reset_at <= ${now}::timestamptz
              LIMIT ${CLEANUP_BATCH}
            )
          `)
          .catch(() => {});
      }
      if (Number(rows[0]?.count ?? 0) > opts.max) {
        throw new AppError('rate_limited', 429, message);
      }
    },
  };
}
