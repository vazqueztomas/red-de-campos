// drizzle-kit entrecomilla el dataType de los customType: "geography(Point,4326)" no es un tipo válido.
// Se corre después de `drizzle-kit generate` (ver script db:generate) y es idempotente.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../drizzle');
for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql'))) {
  const p = join(dir, f);
  const src = readFileSync(p, 'utf8');
  const out = src.replace(
    /"((?:geography\((?:Point|Polygon)|geometry\(MultiPolygon),4326\))"/g,
    '$1',
  );
  if (out !== src) {
    writeFileSync(p, out);
    console.log(`fix-geography: ${f}`);
  }
}
