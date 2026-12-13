import Dexie, { type EntityTable } from 'dexie';

/**
 * Esquema Dexie de la PWA. Vacío a propósito (tarea 8.1): 9.2 define `Ficha` y 9.3 define
 * `OutboxItem` y sus índices; solo se agregan versiones nuevas acá, sin tocar otros archivos.
 */
// biome-ignore lint/suspicious/noEmptyInterface: se completa en 9.2
export interface Ficha {}
// biome-ignore lint/suspicious/noEmptyInterface: se completa en 9.3
export interface OutboxItem {}

export class CamposDB extends Dexie {
  fichas!: EntityTable<Ficha, never>;
  outbox!: EntityTable<OutboxItem, never>;

  constructor() {
    super('campos');
    this.version(1).stores({
      fichas: '',
      outbox: '',
    });
  }
}

let instance: CamposDB | undefined;
/** Instancia perezosa: solo existe en el navegador (IndexedDB). */
export function getDb(): CamposDB {
  instance ??= new CamposDB();
  return instance;
}
