import { type SubmitLluviaInput, submitLluvia } from '@/features/carga/lluvia-submit';
import { ApiError } from '@/lib/api';
import { getDb, type OutboxItem } from './db';

/**
 * Outbox de lluvias offline (9.3). Cada item conserva el UUID generado por el cliente, así que el
 * PUT `/campos/:id/lluvias/:lluviaId` es idempotente: reenviar nunca duplica.
 */

export type EnqueueInput = Omit<SubmitLluviaInput, 'lluviaId'> & { lluviaId: string };

export async function enqueueLluvia(input: EnqueueInput): Promise<OutboxItem> {
  const db = getDb();
  return db.transaction('rw', db.outbox, async () => {
    const last = await db.outbox.orderBy('createdAt').last();
    const item: OutboxItem = {
      id: input.lluviaId,
      campoId: input.campoId,
      fecha: input.fecha,
      mm: input.mm,
      pluviometroId: input.pluviometroId ?? null,
      nota: input.nota ?? null,
      createdAt: Math.max(Date.now(), (last?.createdAt ?? 0) + 1),
      status: 'pendiente',
      intentos: 0,
    };
    await db.outbox.put(item);
    return item;
  });
}

export async function listOutbox(campoId?: string): Promise<OutboxItem[]> {
  const all = await getDb().outbox.orderBy('createdAt').toArray();
  return campoId ? all.filter((i) => i.campoId === campoId) : all;
}

export async function countPendientes(): Promise<number> {
  return getDb().outbox.count();
}

export async function descartar(id: string): Promise<void> {
  await getDb().outbox.delete(id);
}

/** Conflicto 409: reenviar con el id de la lluvia existente (reemplaza su valor). */
export async function resolverReemplazar(id: string): Promise<boolean> {
  const db = getDb();
  const item = await db.outbox.get(id);
  if (item?.status !== 'conflicto' || !item.existente) return false;
  await db.outbox.update(id, {
    status: 'pendiente',
    reemplazaId: item.existente.id,
    existente: null,
  });
  return true;
}

/** Reabre un item en `error` para reenviarlo tal cual. */
export async function reintentarItem(id: string): Promise<void> {
  await getDb().outbox.update(id, {
    status: 'pendiente',
    errorCode: undefined,
    errorMessage: undefined,
  });
}

// --- Flush -----------------------------------------------------------------------------------

/** 401: el flush queda frenado hasta que el usuario vuelva a iniciar sesión. */
let authBlocked = false;
const authListeners = new Set<() => void>();

export function isAuthBlocked(): boolean {
  return authBlocked;
}
export function setAuthBlocked(v: boolean): void {
  if (authBlocked === v) return;
  authBlocked = v;
  for (const l of authListeners) l();
}
export function subscribeAuthBlocked(l: () => void): () => void {
  authListeners.add(l);
  return () => authListeners.delete(l);
}

export type FlushResult = {
  enviados: number;
  conflictos: number;
  errores: number;
  /** Por qué se cortó antes de terminar. */
  frenado: null | 'auth' | 'red' | 'bloqueado';
};

const LOCK_NAME = 'campos-outbox-flush';
let enCurso: Promise<FlushResult> | null = null;

/**
 * Envía en orden los items `pendiente`. Un doble llamado en la misma pestaña comparte la misma
 * corrida; entre pestañas se usa un Web Lock (`ifAvailable`), y aun así el PUT es idempotente.
 */
export function flushOutbox(): Promise<FlushResult> {
  if (enCurso) return enCurso;
  const run = withLock(doFlush).finally(() => {
    enCurso = null;
  });
  enCurso = run;
  return run;
}

async function withLock(fn: () => Promise<FlushResult>): Promise<FlushResult> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) return fn();
  const res = await locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) =>
    lock ? fn() : null,
  );
  return res ?? { enviados: 0, conflictos: 0, errores: 0, frenado: 'bloqueado' };
}

async function doFlush(): Promise<FlushResult> {
  const out: FlushResult = { enviados: 0, conflictos: 0, errores: 0, frenado: null };
  if (authBlocked) return { ...out, frenado: 'auth' };
  const db = getDb();
  const items = (await db.outbox.orderBy('createdAt').toArray()).filter(
    (i) => i.status === 'pendiente',
  );
  for (const item of items) {
    // Otra pestaña pudo haberlo enviado o descartado mientras tanto.
    const actual = await db.outbox.get(item.id);
    if (actual?.status !== 'pendiente') continue;
    const res = await submitLluvia({
      campoId: actual.campoId,
      lluviaId: actual.reemplazaId ?? actual.id,
      fecha: actual.fecha,
      mm: actual.mm,
      pluviometroId: actual.pluviometroId,
      nota: actual.nota,
    });
    if (res.ok) {
      await db.outbox.delete(actual.id);
      out.enviados++;
      continue;
    }
    if (res.kind === 'duplicada') {
      await db.outbox.update(actual.id, {
        status: 'conflicto',
        reemplazaId: undefined,
        existente: res.existente ? { id: res.existente.id, mm: res.existente.mm } : null,
      });
      out.conflictos++;
      continue;
    }
    if (res.kind === 'network') {
      out.frenado = 'red';
      return out;
    }
    const err = res.error;
    if (err instanceof ApiError && err.status === 401) {
      setAuthBlocked(true);
      out.frenado = 'auth';
      return out;
    }
    if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 429) {
      await db.outbox.update(actual.id, {
        status: 'error',
        errorCode: err.code,
        errorMessage: err.message,
      });
      out.errores++;
      continue;
    }
    // 5xx, 429 u otro fallo transitorio: se reintenta más tarde, conservando el orden.
    await db.outbox.update(actual.id, { intentos: actual.intentos + 1 });
    out.frenado = 'red';
    return out;
  }
  return out;
}
