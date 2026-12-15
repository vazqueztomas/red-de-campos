import type { VisitaInput } from '@campos/shared/visitas';
import { uploadFile } from '@/features/carga/uploads';
import { ApiError, api } from '@/lib/api';
import { getDb, type VisitaPendiente } from './db';
import { isAuthBlocked, setAuthBlocked } from './outbox';

/**
 * Cola de visitas de la bitácora. Primero se suben las fotos (una por una, guardando la clave de
 * cada una) y recién después se hace el PUT idempotente de la visita. Un corte en cualquier punto
 * retoma desde donde quedó y nunca duplica.
 */

export type EnqueueVisita = Omit<
  VisitaPendiente,
  'createdAt' | 'status' | 'intentos' | 'errorCode' | 'errorMessage' | 'fotos'
> & { fotos: Blob[] };

export async function enqueueVisita(input: EnqueueVisita): Promise<VisitaPendiente> {
  const db = getDb();
  const last = await db.visitasPendientes.orderBy('createdAt').last();
  const item: VisitaPendiente = {
    ...input,
    fotos: input.fotos.map((blob) => ({ blob })),
    createdAt: Math.max(Date.now(), (last?.createdAt ?? 0) + 1),
    status: 'pendiente',
    intentos: 0,
  };
  await db.visitasPendientes.put(item);
  return item;
}

export async function listVisitasPendientes(campoId?: string): Promise<VisitaPendiente[]> {
  const all = await getDb().visitasPendientes.orderBy('createdAt').toArray();
  return campoId ? all.filter((i) => i.campoId === campoId) : all;
}

export async function descartarVisita(id: string): Promise<void> {
  await getDb().visitasPendientes.delete(id);
}

export async function reintentarVisita(id: string): Promise<void> {
  await getDb().visitasPendientes.update(id, {
    status: 'pendiente',
    errorCode: undefined,
    errorMessage: undefined,
  });
}

export type FlushVisitasResult = {
  enviadas: number;
  errores: number;
  frenado: null | 'auth' | 'red' | 'bloqueado';
};

const LOCK_NAME = 'campos-visitas-flush';
let enCurso: Promise<FlushVisitasResult> | null = null;

export function flushVisitas(): Promise<FlushVisitasResult> {
  if (enCurso) return enCurso;
  const run = withLock(doFlush).finally(() => {
    enCurso = null;
  });
  enCurso = run;
  return run;
}

async function withLock(fn: () => Promise<FlushVisitasResult>): Promise<FlushVisitasResult> {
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

async function doFlush(): Promise<FlushVisitasResult> {
  const out: FlushVisitasResult = { enviadas: 0, errores: 0, frenado: null };
  if (isAuthBlocked()) return { ...out, frenado: 'auth' };
  const db = getDb();
  const items = (await db.visitasPendientes.orderBy('createdAt').toArray()).filter(
    (i) => i.status === 'pendiente',
  );
  for (const item of items) {
    const actual = await db.visitasPendientes.get(item.id);
    if (actual?.status !== 'pendiente') continue;
    try {
      const fotos = [...actual.fotos];
      for (let i = 0; i < fotos.length; i++) {
        const f = fotos[i]!;
        if (f.key) continue;
        const key = await uploadFile({
          campoId: actual.campoId,
          kind: 'visita_foto',
          file: f.blob,
          contentType: 'image/jpeg',
        });
        fotos[i] = { ...f, key };
        // Se guarda enseguida: si se corta antes del PUT, esta foto no se vuelve a subir.
        await db.visitasPendientes.update(actual.id, { fotos });
      }
      const body: VisitaInput = {
        visitadaAt: actual.visitadaAt,
        nota: actual.nota,
        loteId: actual.loteId,
        ubicacion: actual.ubicacion,
        precisionM: actual.precisionM,
        fotoKeys: fotos.map((f) => f.key!),
      };
      await api(`/campos/${actual.campoId}/visitas/${actual.id}`, { method: 'PUT', body });
      await db.visitasPendientes.delete(actual.id);
      out.enviadas++;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthBlocked(true);
        out.frenado = 'auth';
        return out;
      }
      if (esTransitorio(err)) {
        await db.visitasPendientes.update(actual.id, { intentos: actual.intentos + 1 });
        out.frenado = 'red';
        return out;
      }
      const e = err as ApiError;
      await db.visitasPendientes.update(actual.id, {
        status: 'error',
        errorCode: e.code,
        errorMessage: e.message,
      });
      out.errores++;
    }
  }
  return out;
}
