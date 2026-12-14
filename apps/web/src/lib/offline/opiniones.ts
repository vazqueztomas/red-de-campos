import { ApiError, api } from '@/lib/api';
import { getDb, type OpinionPendiente } from './db';

/**
 * Cola de opiniones sin conexión. El servidor es idempotente por `clientId`, así que reenviar
 * nunca duplica. Una opinión que el servidor rechaza por inválida (4xx) se descarta: no tiene arreglo.
 */
export type OpinionEnvio = Omit<OpinionPendiente, 'createdAt'>;

export async function enqueueOpinion(op: OpinionEnvio): Promise<void> {
  await getDb().opinionesPendientes.put({ ...op, createdAt: Date.now() });
}

export async function countOpinionesPendientes(): Promise<number> {
  return getDb().opinionesPendientes.count();
}

export async function postOpinion(op: OpinionEnvio): Promise<void> {
  await api('/opiniones', {
    method: 'POST',
    body: {
      clientId: op.clientId,
      puntaje: op.puntaje,
      tipo: op.tipo,
      mensaje: op.mensaje,
      contactoOk: op.contactoOk,
      contacto: op.contacto,
      pantalla: op.pantalla,
      version: op.version,
    },
  });
}

let enCurso: Promise<number> | null = null;

/** Envía en orden las opiniones guardadas. Devuelve cuántas se enviaron. Frena ante fallos transitorios. */
export function flushOpiniones(): Promise<number> {
  enCurso ??= doFlush().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

async function doFlush(): Promise<number> {
  const db = getDb();
  const items = await db.opinionesPendientes.orderBy('createdAt').toArray();
  let enviadas = 0;
  for (const item of items) {
    try {
      await postOpinion(item);
    } catch (err) {
      const transitorio =
        !(err instanceof ApiError) || err.status === 0 || err.status === 429 || err.status >= 500;
      if (transitorio) break;
    }
    await db.opinionesPendientes.delete(item.clientId);
    enviadas++;
  }
  return enviadas;
}
