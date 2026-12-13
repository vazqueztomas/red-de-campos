// Se ejecuta antes de levantar la API en el contenedor (ver apps/api/Dockerfile).
// Migra y siembra países/áreas (idempotente). Se copia a apps/api/prestart.ts dentro de la imagen.
import { createDb } from './src/db/client';
import { runMigrations } from './src/db/migrate';
import { seedGeo } from './src/db/seed-geo';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL');

console.log('[prestart] aplicando migraciones');
await runMigrations(url);

console.log('[prestart] sembrando países y áreas (idempotente)');
const { db, pool } = createDb(url);
try {
  await seedGeo(db);
} finally {
  await pool.end();
}
console.log('[prestart] listo');
