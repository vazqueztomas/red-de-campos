// `pnpm --filter api suelos:load <archivo.geojsonl[.gz]>`: carga las Cartas de Suelos del INTA.
// El archivo sale de `scripts/suelos-inta.sh` (baja el RAR de Zenodo, verifica el md5 y convierte
// el shapefile a GeoJSONSeq con ogr2ogr). Idempotente: se puede volver a correr.
import { loadDotEnv } from '../env';
import { loadGeoJsonSeq } from '../modules/suelo-referencia/load';
import { createDb } from './client';

loadDotEnv();
const url = process.env.DATABASE_URL;
const file = process.argv[2];
if (!url || !file) {
  console.error('Uso: DATABASE_URL=... pnpm --filter api suelos:load <archivo.geojsonl[.gz]>');
  process.exit(1);
}
const { db, pool } = createDb(url, { max: 2 });
try {
  const n = await loadGeoJsonSeq(db, file);
  console.log(`Unidades de suelo cargadas: ${n}`);
} finally {
  await pool.end();
}
