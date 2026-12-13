import { customType, index, integer, jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, pk } from './_common';

/** Polígonos de cartografía (solo se escriben desde el cargador, como GeoJSON). */
const multiPolygon = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'geometry(MultiPolygon,4326)';
  },
});

/** Componente de una unidad cartográfica (serie de suelo y su proporción). */
export interface SueloComponente {
  serie: string;
  porcentaje: number;
  fase: string | null;
  posicion: string | null;
  taxonomia: string | null;
}

/**
 * Unidades cartográficas de suelo de referencia (p. ej. Cartas de Suelos del INTA, Buenos Aires
 * 1:50.000, CC BY 4.0). Se cargan con `pnpm --filter api suelos:load`; son datos públicos, no del campo.
 */
export const sueloUnidades = pgTable(
  'suelo_unidades',
  {
    id: pk(),
    /** `inta_ba_50k`. */
    fuente: text('fuente').notNull(),
    /** Id del polígono en la fuente (para recargar sin duplicar). */
    fuenteId: integer('fuente_id').notNull(),
    simbolo: text('simbolo').notNull(),
    nombre: text('nombre'),
    tipo: text('tipo'),
    /** Clase y subclase de capacidad de uso (p. ej. `IIIe`, `I-3`, `VIIws`). */
    capacidadUso: text('capacidad_uso'),
    paisaje: text('paisaje'),
    componentes: jsonb('componentes').$type<SueloComponente[]>().notNull(),
    geom: multiPolygon('geom').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('suelo_unidades_fuente_unq').on(t.fuente, t.fuenteId),
    index('suelo_unidades_geom_gix').using('gist', t.geom),
  ],
);
