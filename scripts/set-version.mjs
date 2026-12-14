// Escribe la versión que calculó semantic-release en los package.json del monorepo.
// Uso: node scripts/set-version.mjs 0.2.0
import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version ?? '')) {
  console.error(`Versión inválida: ${version}`);
  process.exit(1);
}
for (const file of ['package.json', 'apps/web/package.json', 'apps/api/package.json']) {
  const url = new URL(`../${file}`, import.meta.url);
  const pkg = JSON.parse(readFileSync(url, 'utf8'));
  pkg.version = version;
  writeFileSync(url, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`${file} -> ${version}`);
}
