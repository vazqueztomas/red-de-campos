import Dexie, { type EntityTable } from 'dexie';

/**
 * Esquema Dexie de la PWA. Vacío a propósito (tarea 8.1): 9.2 define `Ficha` y 9.3 define
 * `OutboxItem` y sus índices; solo se agregan versiones nuevas acá, sin tocar otros archivos.
 */
// biome-ignore lint/suspicious/noEmptyInterface: se completa en 9.2
export interface Ficha {}

export type OutboxStatus = 'pendiente' | 'conflicto' | 'error';

/** Lluvia cargada sin conexión, a la espera de enviarse. La clave es el UUID de la lluvia (PUT idempotente). */
export interface OutboxItem {
  /** `lluviaId` generado por el cliente. */
  id: string;
  campoId: string;
  fecha: string;
  mm: number;
  pluviometroId: string | null;
  nota: string | null;
  /** Orden de envío (estrictamente creciente). */
  createdAt: number;
  status: OutboxStatus;
  /** Si está seteado, el PUT va a este id (reemplazo de la lluvia existente). */
  reemplazaId?: string;
  /** Datos de la lluvia que ocupa la fecha (estado `conflicto`). */
  existente?: { id: string; mm: number } | null;
  /** Código de error del servidor (estado `error`). */
  errorCode?: string;
  errorMessage?: string;
  intentos: number;
}

export class CamposDB extends Dexie {
  fichas!: EntityTable<Ficha, never>;
  outbox!: EntityTable<OutboxItem, 'id'>;

  constructor() {
    super('campos');
    this.version(1).stores({
      fichas: '',
      outbox: '',
    });
    // Dexie no permite cambiar la clave primaria: se descarta la tabla vacía de la v1 y se recrea.
    // (Versiones 20/21 para no chocar con las que agregue 9.2 para `fichas`.)
    this.version(20).stores({ outbox: null });
    this.version(21).stores({ outbox: 'id, campoId, status, createdAt' });
  }
}

let instance: CamposDB | undefined;
/** Instancia perezosa: solo existe en el navegador (IndexedDB). */
export function getDb(): CamposDB {
  instance ??= new CamposDB();
  return instance;
}
