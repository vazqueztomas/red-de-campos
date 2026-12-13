import { getDb } from './db';

export interface FichaCacheada {
  campoId: string;
  data: unknown;
  savedAt: string;
  etag: string | null;
}

/**
 * Caché de fichas en IndexedDB. Todas las operaciones son a prueba de fallos: si IndexedDB no está
 * disponible (modo privado, SSR, jsdom) la ficha simplemente no se cachea.
 */
export async function leerFicha(campoId: string): Promise<FichaCacheada | null> {
  try {
    return (await getDb().fichas.get(campoId)) ?? null;
  } catch {
    return null;
  }
}

export async function guardarFicha(
  campoId: string,
  data: unknown,
  etag: string | null,
  now = new Date(),
): Promise<void> {
  try {
    await getDb().fichas.put({ campoId, data, etag, savedAt: now.toISOString() });
  } catch {
    // sin caché: no es un error para el usuario
  }
}

/** 304: el servidor confirmó que la copia sigue vigente. */
export async function tocarFicha(campoId: string, now = new Date()): Promise<void> {
  try {
    await getDb().fichas.update(campoId, { savedAt: now.toISOString() });
  } catch {
    // idem
  }
}

export async function borrarFicha(campoId: string): Promise<void> {
  try {
    await getDb().fichas.delete(campoId);
  } catch {
    // idem
  }
}
