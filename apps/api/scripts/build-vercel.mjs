// Empaqueta la API para Vercel en un solo archivo: dist/vercel/index.mjs (lo reexporta api/index.mjs).
//
// Por qué un bundle y no el TS tal cual:
// - La API corre con tsx: imports sin extensión y `@campos/shared` exporta .ts crudos. Node nativo
//   (lo que ejecuta Vercel) no resuelve ninguna de las dos cosas.
// - `@fastify/autoload` lista `src/modules` en tiempo de ejecución con un import() de ruta variable:
//   el trazado de archivos de Vercel no lo ve. Acá se reemplaza, solo en el bundle, por un módulo
//   generado que importa estáticamente cada `routes.ts` (mismo filtro que app.ts), así que app.ts
//   no cambia y sumar un módulo sigue sin tocar nada.
//
// Se empaqueta solo el código propio y `@campos/shared`; el resto de los paquetes queda externo y
// Vercel los copia desde node_modules al trazar la función (incluye el binario nativo de argon2).
import { readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modulesDir = join(root, 'src/modules');
// Mismo filtro que el `matchFilter` de app.ts.
const ROUTES_FILE = /(^|[\\/])routes\.(ts|js)$/;

/** Archivos de rutas, en orden estable (como los recorre autoload: alfabético por carpeta). */
export function findRouteFiles(dir = modulesDir) {
  const out = [];
  const walk = (d) => {
    const entries = readdirSync(d, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (ROUTES_FILE.test(p) && !p.endsWith('.d.ts')) out.push(p);
    }
  };
  walk(dir);
  return out;
}

/** Reemplazo estático de @fastify/autoload para las opciones que usa app.ts. */
function staticAutoloadSource(files) {
  const imports = files.map((f, i) => `import * as m${i} from ${JSON.stringify(f)};`).join('\n');
  const list = files.map((_, i) => `m${i}`).join(', ');
  return `${imports}
const modules = [${list}];
export default async function staticAutoload(app, opts) {
  const base = (opts && opts.options) || {};
  for (const mod of modules) {
    const plugin = mod.default;
    if (typeof plugin !== 'function') continue;
    const prefix = (base.prefix || '') + (plugin.autoPrefix || '');
    app.register(plugin, { ...base, prefix });
  }
}
`;
}

const camposPlugin = (routeFiles) => ({
  name: 'campos-vercel',
  setup(b) {
    b.onResolve({ filter: /^@fastify\/autoload$/ }, () => ({
      path: 'static-autoload',
      namespace: 'campos-vercel',
    }));
    b.onLoad({ filter: /.*/, namespace: 'campos-vercel' }, () => ({
      contents: staticAutoloadSource(routeFiles),
      loader: 'js',
      resolveDir: root,
    }));
    // Paquetes externos, salvo el paquete interno (TS sin build, se empaqueta).
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith('@campos/shared')) return undefined;
      return { path: args.path, external: true };
    });
  },
});

export async function buildVercel({ outfile = join(root, 'dist/vercel/index.mjs') } = {}) {
  const routeFiles = findRouteFiles();
  if (routeFiles.length === 0) throw new Error('No se encontraron archivos routes.ts');
  await build({
    entryPoints: [join(root, 'src/vercel.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    sourcemap: true,
    logLevel: 'warning',
    plugins: [camposPlugin(routeFiles)],
  });
  console.log(
    `[build-vercel] ${relative(root, outfile)} con ${routeFiles.length} módulos de rutas: ${routeFiles
      .map((f) => relative(modulesDir, dirname(f)))
      .join(', ')}`,
  );
  return { outfile, routeFiles };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildVercel();
}
