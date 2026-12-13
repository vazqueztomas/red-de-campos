import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Carga el .env de la raíz del repo o de apps/api, si existe (no pisa variables ya definidas). */
export function loadDotEnv(): void {
  for (const p of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(p)) process.loadEnvFile(p);
  }
}
