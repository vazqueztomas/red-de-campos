import { type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import { customType } from 'drizzle-orm/pg-core';

export type GeoPoint = { type: 'Point'; coordinates: [lng: number, lat: number] };
export type GeoPolygon = { type: 'Polygon'; coordinates: number[][][] };

function geographyType<T extends GeoPoint | GeoPolygon>(subtype: 'Point' | 'Polygon') {
  // Solo se usa para ESCRIBIR (GeoJSON → ST_GeomFromGeoJSON). Para leer, usar `geoJson(col)`:
  // el driver devuelve EWKB en hex, no GeoJSON.
  return customType<{ data: T; driverData: string | SQL }>({
    dataType() {
      return `geography(${subtype},4326)`;
    },
    toDriver(value: T): SQL {
      return sql`ST_GeomFromGeoJSON(${JSON.stringify(value)}::text)::geography`;
    },
    fromDriver(value: string | SQL): T {
      return value as unknown as T;
    },
  });
}

export const geographyPoint = geographyType<GeoPoint>('Point');
export const geographyPolygon = geographyType<GeoPolygon>('Polygon');

/** Para leer una columna geography como GeoJSON dentro de un select. */
export function geoJson<T extends GeoPoint | GeoPolygon = GeoPoint>(col: SQLWrapper) {
  return sql<T>`ST_AsGeoJSON(${col})::json`;
}

/** Punto geography(4326) desde lng/lat, para usar en INSERT/UPDATE o filtros. */
export function makePoint(lng: number, lat: number) {
  return sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
}
