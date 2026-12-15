import type { LaboresResponse, LaborInput } from '@campos/shared/labores';
import Dexie, { type EntityTable } from 'dexie';

/**
 * Esquema Dexie de la PWA. Solo se agregan versiones nuevas (nunca se editan las existentes).
 */

/** Ficha completa cacheada (tarea 9.2). Solo se guardan fichas realmente abiertas. */
export interface Ficha {
  campoId: string;
  /** Respuesta de `GET /campos/:id/ficha` tal cual (las URLs firmadas vencen a los 10 min). */
  data: unknown;
  /** ISO: última vez que se obtuvo o se revalidó con el servidor. */
  savedAt: string;
  etag: string | null;
}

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

/** Opinión escrita sin conexión, a la espera de enviarse. La clave es el UUID que genera el navegador (el POST es idempotente). */
export interface OpinionPendiente {
  clientId: string;
  puntaje: number;
  tipo: string;
  mensaje?: string;
  contactoOk: boolean;
  contacto?: string;
  pantalla?: string;
  version?: string;
  createdAt: number;
}

export type VisitaPendienteStatus = 'pendiente' | 'error';

/**
 * Visita de la bitácora guardada en el celular, a la espera de enviarse. La clave es el UUID de la
 * visita (el PUT es idempotente). Las fotos viven acá como blobs ya reducidos; cada una guarda su
 * `key` apenas se sube, así un corte a mitad de camino no repite subidas.
 */
export interface VisitaPendiente {
  id: string;
  campoId: string;
  loteId: string | null;
  /** ISO: hora real de la visita (no la del envío). */
  visitadaAt: string;
  nota: string;
  ubicacion: { lat: number; lng: number } | null;
  precisionM: number | null;
  fotos: { blob: Blob; key?: string }[];
  createdAt: number;
  status: VisitaPendienteStatus;
  errorCode?: string;
  errorMessage?: string;
  intentos: number;
}

export type LaborPendienteStatus = 'pendiente' | 'error';

/** Labor guardada en el celular a la espera de enviarse. La clave es el UUID de la labor (el PUT es idempotente). */
export interface LaborPendiente {
  id: string;
  campoId: string;
  input: LaborInput;
  createdAt: number;
  status: LaborPendienteStatus;
  errorCode?: string;
  errorMessage?: string;
  intentos: number;
}

/** Última respuesta de labores de un campo, para verlas sin conexión. */
export interface LaboresCache {
  campoId: string;
  data: LaboresResponse;
  savedAt: number;
}

export class CamposDB extends Dexie {
  fichas!: EntityTable<Ficha, 'campoId'>;
  outbox!: EntityTable<OutboxItem, 'id'>;
  opinionesPendientes!: EntityTable<OpinionPendiente, 'clientId'>;
  visitasPendientes!: EntityTable<VisitaPendiente, 'id'>;
  laboresPendientes!: EntityTable<LaborPendiente, 'id'>;
  laboresCache!: EntityTable<LaboresCache, 'campoId'>;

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
    // 9.2: igual que outbox, la clave de `fichas` pasa a `campoId` (v22 descarta la tabla vacía de la v1).
    this.version(22).stores({ fichas: null });
    this.version(23).stores({ fichas: 'campoId' });
    this.version(24).stores({ opinionesPendientes: 'clientId, createdAt' });
    this.version(25).stores({ visitasPendientes: 'id, campoId, status, createdAt' });
    this.version(26).stores({
      laboresPendientes: 'id, campoId, status, createdAt',
      laboresCache: 'campoId',
    });
  }
}

let instance: CamposDB | undefined;
/** Instancia perezosa: solo existe en el navegador (IndexedDB). */
export function getDb(): CamposDB {
  instance ??= new CamposDB();
  return instance;
}
