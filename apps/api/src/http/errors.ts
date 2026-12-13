import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { Db } from '../db/client';
import { appErrors } from '../db/schema/admin';

/** Error de dominio: se serializa como `{ error: { code, message } }`. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

const CODE_BY_STATUS: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method_not_allowed',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  429: 'rate_limited',
};

function body(code: string, message: string, details?: unknown) {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

/**
 * Guarda el 5xx en `app_errors` para el tablero del super admin (no bloqueante). Se guarda el
 * patrón de la ruta (sin ids) y el mensaje recortado; nunca el cuerpo ni los headers del pedido.
 */
function recordError(req: FastifyRequest, err: Error) {
  const db = (req.server as { db?: Db }).db;
  if (!db) return;
  const route = req.routeOptions?.url ?? 'desconocida';
  void db
    .insert(appErrors)
    .values({ method: req.method, route, status: 500, message: err.message.slice(0, 300) })
    .catch((e: unknown) => req.log.error({ err: e }, 'no se pudo guardar el error'));
}

export function registerErrorHandler(app: FastifyInstance) {
  app.setNotFoundHandler((_req, reply) => {
    reply.status(404).send(body('not_found', 'Recurso no encontrado'));
  });

  app.setErrorHandler((err: FastifyError | Error, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send(body(err.code, err.message, err.details));
    }
    if (err instanceof ZodError) {
      return reply.status(400).send(
        body(
          'validation_error',
          'Datos inválidos',
          err.issues.map((i) => ({ path: i.path, message: i.message })),
        ),
      );
    }
    const status = (err as FastifyError).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.status(status).send(body(CODE_BY_STATUS[status] ?? 'bad_request', err.message));
    }
    req.log.error(err);
    recordError(req, err);
    return reply.status(500).send(body('internal_error', 'Error interno'));
  });
}
