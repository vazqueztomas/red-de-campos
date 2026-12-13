import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

export interface CreateDbOptions {
  /** Conexiones máximas del pool. Default 10 (servidor); en serverless conviene poco (p. ej. 3). */
  max?: number;
}

export function createDb(connectionString: string, opts: CreateDbOptions = {}) {
  const pool = new pg.Pool({ connectionString, max: opts.max ?? 10 });
  const db = drizzle(pool, { schema });
  return { db, pool };
}

export type Db = ReturnType<typeof createDb>['db'];
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Lo que aceptan los services: la conexión o una transacción. */
export type DbOrTx = Db | Tx;
