import type { SueloReferencia, SueloReferenciaUnidad } from '@campos/shared/suelo-referencia';
import { sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import type { SueloComponente } from '../../db/schema/suelos';
import { INTA_BA_50K } from './load';

export const FUENTE_INTA_BA = {
  nombre: 'Cartas de Suelos de la República Argentina, provincia de Buenos Aires (INTA)',
  escala: '1:50.000',
  licencia: 'CC BY 4.0',
  url: 'https://doi.org/10.5281/zenodo.7837681',
};

/** Radio de la zona alrededor del punto público: igual al desplazamiento máximo (3 km). */
const ZONA_M = 3000;

type Row = {
  simbolo: string;
  nombre: string | null;
  tipo: string | null;
  capacidad_uso: string | null;
  paisaje: string | null;
  componentes: SueloComponente[];
  pct: number | null;
};

const toUnidad = (r: Row): SueloReferenciaUnidad => ({
  simbolo: r.simbolo,
  nombre: r.nombre,
  tipo: r.tipo,
  capacidadUso: r.capacidad_uso,
  paisaje: r.paisaje,
  componentes: r.componentes,
  porcentajeZona: r.pct == null ? null : Number(r.pct),
});

/** Unidad de suelo en un punto (la ubicación REAL; solo para quien tiene acceso al campo). */
export async function sueloEnPunto(
  db: DbOrTx,
  p: { lat: number; lng: number },
): Promise<SueloReferencia> {
  const { rows } = await db.execute<Row>(sql`
    SELECT simbolo, nombre, tipo, capacidad_uso, paisaje, componentes, NULL::numeric AS pct
    FROM suelo_unidades
    WHERE fuente = ${INTA_BA_50K}
      AND ST_Covers(geom, ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326))
    LIMIT 1`);
  return {
    fuente: FUENTE_INTA_BA,
    alcance: 'campo',
    disponible: rows.length > 0,
    unidades: rows.map(toUnidad),
  };
}

/**
 * Unidades que ocupan la zona de 3 km alrededor del punto PÚBLICO, con su porcentaje. No delata la
 * ubicación real: el campo está en algún lugar de ese círculo.
 */
export async function sueloEnZona(
  db: DbOrTx,
  p: { lat: number; lng: number },
): Promise<SueloReferencia> {
  const { rows } = await db.execute<Row>(sql`
    WITH zona AS (
      SELECT ST_Buffer(ST_MakePoint(${p.lng}, ${p.lat})::geography, ${ZONA_M})::geometry AS g
    )
    SELECT u.simbolo, u.nombre, u.tipo, u.capacidad_uso, u.paisaje, u.componentes,
           round((ST_Area(ST_Intersection(u.geom, zona.g)) / ST_Area(zona.g) * 100)::numeric, 0) AS pct
    FROM suelo_unidades u, zona
    WHERE u.fuente = ${INTA_BA_50K} AND ST_Intersects(u.geom, zona.g)
    ORDER BY pct DESC
    LIMIT 5`);
  const unidades = rows.map(toUnidad).filter((u) => (u.porcentajeZona ?? 0) >= 1);
  return { fuente: FUENTE_INTA_BA, alcance: 'zona', disponible: unidades.length > 0, unidades };
}
