import type { LaboresResponse, LaborInput } from '@campos/shared/labores';
import { ApiError, api } from '@/lib/api';
import { getDb, type LaborPendiente } from './db';
import { isAuthBlocked, setAuthBlocked } from './outbox';

/**
 * Cola de labores del calendario. El PUT es idempotente por UUID: volver a guardar la misma labor
 * (p. ej. marcarla como hecha sin conexión) pisa la entrada pendiente y nunca duplica.
 */

export async function enqueueLabor(
  id: string,
  campoId: string,
  input: LaborInput,
): Promise<LaborPendiente> {
  const db = getDb();
  const last = await db.laboresPendientes.orderBy('createdAt').last();
  const item: LaborPendiente = {
    id,
    campoId,
    input,
    createdAt: Math.max(Date.now(), (last?.createdAt ?? 0) + 1),
    status: 'pendiente',
    intentos: 0,
  };
  await db.laboresPendientes.put(item);
  return item;
}

export async function listLaboresPendientes(campoId?: string): Promise<LaborPendiente[]> {
  const all = await getDb().laboresPendientes.orderBy('createdAt').toArray();
  return campoId ? all.filter((i) => i.campoId === campoId) : all;
}

export async function descartarLabor(id: string): Promise<void> {
  await getDb().laboresPendientes.delete(id);
}

export async function reintentarLabor(id: string): Promise<void> {
  await getDb().laboresPendientes.update(id, {
    status: 'pendiente',
    errorCode: undefined,
    errorMessage: undefined,
  });
}

export async function guardarCacheLabores(campoId: string, data: LaboresResponse): Promise<void> {
  await getDb().laboresCache.put({ campoId, data, savedAt: Date.now() });
}

export async function leerCacheLabores(campoId: string) {
  return getDb().laboresCache.get(campoId);
}

export type FlushLaboresResult = {
  enviadas: number;
  errores: number;
  frenado: null | 'auth' | 'red' | 'bloqueado';
};

const LOCK_NAME = 'campos-labores-flush';
let enCurso: Promise<FlushLaboresResult> | null = null;

export function flushLabores(): Promise<FlushLaboresResult> {
  if (enCurso) return enCurso;
  const run = withLock(doFlush).finally(() => {
    enCurso = null;
  });
  enCurso = run;
  return run;
}

async function withLock(fn: () => Promise<FlushLaboresResult>): Promise<FlushLaboresResult> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return fn();
  const res = await locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) =>
    lock ? fn() : null,
  );
  return res ?? { enviadas: 0, errores: 0, frenado: 'bloqueado' };
}

function esTransitorio(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  return err.status === 0 || err.status === 429 || err.status >= 500;
}

async function doFlush(): Promise<FlushLaboresResult> {
  const out: FlushLaboresResult = { enviadas: 0, errores: 0, frenado: null };
  if (isAuthBlocked()) return { ...out, frenado: 'auth' };
  const db = getDb();
  const items = (await db.laboresPendientes.orderBy('createdAt').toArray()).filter(
    (i) => i.status === 'pendiente',
  );
  for (const item of items) {
    const actual = await db.laboresPendientes.get(item.id);
    if (actual?.status !== 'pendiente') continue;
    try {
      await api(`/campos/${actual.campoId}/labores/${actual.id}`, {
        method: 'PUT',
        body: actual.input,
      });
      // Si mientras se enviaba la volvieron a editar, se conserva la versión nueva.
      const despues = await db.laboresPendientes.get(actual.id);
      if (despues && despues.createdAt === actual.createdAt) {
        await db.laboresPendientes.delete(actual.id);
      }
      out.enviadas++;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthBlocked(true);
        out.frenado = 'auth';
        return out;
      }
      if (esTransitorio(err)) {
        await db.laboresPendientes.update(actual.id, { intentos: actual.intentos + 1 });
        out.frenado = 'red';
        return out;
      }
      const e = err as ApiError;
      await db.laboresPendientes.update(actual.id, {
        status: 'error',
        errorCode: e.code,
        errorMessage: e.message,
      });
      out.errores++;
    }
  }
  return out;
}
