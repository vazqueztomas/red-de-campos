// Copia el worker de MapLibre a `public/maplibre/`. MapLibre 6 lo busca al lado de su propio
// módulo (`import.meta.url`), y en el bundle de Next ese archivo no existe: sin worker no se
// dibuja ninguna capa GeoJSON (zonas aproximadas, lotes, dibujo). `<Mapa>` llama a
// `setWorkerUrl()` con esta copia. Corre antes de `dev` y `build`; el archivo no se versiona.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkgPath = require.resolve('maplibre-gl/package.json');
const { version } = JSON.parse(readFileSync(pkgPath, 'utf8'));
const src = join(dirname(pkgPath), 'dist', 'maplibre-gl-worker.mjs');
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'maplibre');
mkdirSync(outDir, { recursive: true });
copyFileSync(src, join(outDir, 'maplibre-gl-worker.mjs'));
console.log(`maplibre-gl ${version}: worker copiado a public/maplibre/`);
