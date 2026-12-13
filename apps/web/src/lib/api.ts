import type { ZodType } from 'zod';
import { API_BASE } from './config';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Esquema de `@campos/shared` para validar la respuesta. */
  schema?: ZodType<T>;
  signal?: AbortSignal;
  /** Headers extra (p. ej. `If-None-Match`). */
  headers?: Record<string, string>;
  /** Recibe la respuesta cruda antes de parsearla (p. ej. para leer el `ETag`). */
  onResponse?: (res: Response) => void;
}

function buildUrl(path: string, query?: ApiOptions<unknown>['query']): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null) qs.set(k, String(v));
  }
  const s = qs.toString();
  return `${API_BASE}${path}${s ? `?${s}` : ''}`;
}

export async function api<T = unknown>(path: string, opts: ApiOptions<T> = {}): Promise<T> {
  const { method = 'GET', body, query, schema, signal, onResponse } = opts;
  const headers: Record<string, string> = { 'X-Requested-With': 'campos', ...opts.headers };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'network_error', 'No se pudo conectar con el servidor');
  }

  onResponse?.(res);
  const text = await res.text();
  let json: unknown;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
  }

  if (!res.ok) {
    const e = (
      json as { error?: { code?: string; message?: string; details?: unknown } } | undefined
    )?.error;
    throw new ApiError(
      res.status,
      e?.code ?? 'unknown_error',
      e?.message ?? res.statusText ?? 'Error',
      e?.details,
    );
  }
  if (!text) return undefined as T;
  return schema ? schema.parse(json) : (json as T);
}
