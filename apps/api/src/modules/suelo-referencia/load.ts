import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import type { SueloComponente } from '../../db/schema/suelos';

/** Fuente de las Cartas de Suelos del INTA, provincia de Buenos Aires, 1:50.000. */
const RS = String.fromCharCode(0x1e);

export const INTA_BA_50K = 'inta_ba_50k';

type Props = Record<string, string | number | null | undefined>;

const txt = (v: unknown) =>
  typeof v === 'string' && v.trim() !== '' && v.trim() !== '0' ? v.trim() : null;

/** Convierte los atributos de la carta (SERIE1..6, PORC1..6, FASE, POSIC, taxo_*) en componentes. */
export function componentesDe(p: Props): SueloComponente[] {
  const taxo = [p.taxo_ppal, p.taxo_2rio, p.taxo_3rio, p.taxo_4rio, p.taxo_5, p.taxo_6];
  const out: SueloComponente[] = [];
  for (let i = 1; i <= 6; i++) {
    const serie = txt(p[`SERIE${i}`]);
    const porcentaje = Number(p[`PORC${i}`] ?? 0);
    if (!serie && !porcentaje) continue;
    out.push({
      serie: serie ?? txt(p.Nombre_UC) ?? 'Sin dato',
      porcentaje,
      fase: txt(p[`FASE${i}`]),
      posicion: txt(p[`POSIC${i}`]),
      taxonomia: txt(taxo[i - 1]),
    });
  }
  return out;
}

export interface SueloFeature {
  properties: Props;
  geometry: unknown;
}

/** Inserta o reemplaza las unidades (idempotente por `fuente` + id del polígono). */
export async function upsertUnidades(db: DbOrTx, fuente: string, features: SueloFeature[]) {
  for (const f of features) {
    const p = f.properties;
    const fuenteId = Number(p.OBJECTID_1 ?? p.OBJECTID);
    if (!Number.isFinite(fuenteId)) throw new Error('Feature sin OBJECTID_1');
    await db.execute(sql`
      INSERT INTO suelo_unidades
        (fuente, fuente_id, simbolo, nombre, tipo, capacidad_uso, paisaje, componentes, geom)
      VALUES (
        ${fuente}, ${fuenteId}, ${txt(p.SIMBC) ?? '?'}, ${txt(p.Nombre_UC)}, ${txt(p.TIPO)},
        ${txt(p.CAP_USO)}, ${txt(p.PAISAJE)}, ${JSON.stringify(componentesDe(p))}::jsonb,
        ST_Multi(ST_CollectionExtract(ST_MakeValid(
          ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(f.geometry)}), 4326)), 3))
      )
      ON CONFLICT (fuente, fuente_id) DO UPDATE SET
        simbolo = excluded.simbolo, nombre = excluded.nombre, tipo = excluded.tipo,
        capacidad_uso = excluded.capacidad_uso, paisaje = excluded.paisaje,
        componentes = excluded.componentes, geom = excluded.geom`);
  }
}

/** Lee un GeoJSONSeq (una feature por línea; `.gz` opcional) y lo carga. */
export async function loadGeoJsonSeq(db: DbOrTx, path: string, fuente = INTA_BA_50K) {
  const input = createReadStream(path);
  const lines = createInterface({
    input: path.endsWith('.gz') ? input.pipe(createGunzip()) : input,
  });
  let batch: SueloFeature[] = [];
  let n = 0;
  for await (const line of lines) {
    // GeoJSONSeq (RFC 8142) puede empezar cada registro con el separador RS (U+001E).
    const s = (line.startsWith(RS) ? line.slice(1) : line).trim();
    if (!s) continue;
    batch.push(JSON.parse(s) as SueloFeature);
    if (batch.length >= 50) {
      await upsertUnidades(db, fuente, batch);
      n += batch.length;
      batch = [];
    }
  }
  await upsertUnidades(db, fuente, batch);
  return n + batch.length;
}
