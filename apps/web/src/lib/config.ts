import type { MapEnv } from '@/components/map/providers';

/**
 * Base de la API vista desde el navegador. Por defecto `/api`, que Next reescribe a la API
 * (ver `next.config.ts`): así cookie y header CSRF son same-origin y no hace falta CORS.
 */
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

/**
 * Mapa base y satélite: ver `components/map/providers.ts`. En producción va
 * `NEXT_PUBLIC_ARCGIS_API_KEY` (ArcGIS Location Platform). Sin clave ni URL propia se usan OSM y
 * World Imagery públicos, SOLO para desarrollo. Next solo inyecta `NEXT_PUBLIC_*` con acceso
 * literal a `process.env.X`, por eso se listan una por una.
 */
export const MAP_ENV: MapEnv = {
  tilesUrl: process.env.NEXT_PUBLIC_MAP_TILES_URL,
  tilesAttribution: process.env.NEXT_PUBLIC_MAP_TILES_ATTRIBUTION,
  tilesMaxZoom: process.env.NEXT_PUBLIC_MAP_TILES_MAX_ZOOM,
  tileSize: process.env.NEXT_PUBLIC_MAP_TILE_SIZE,
  satelliteUrl: process.env.NEXT_PUBLIC_MAP_SATELLITE_TILES_URL,
  satelliteAttribution: process.env.NEXT_PUBLIC_MAP_SATELLITE_ATTRIBUTION,
  arcgisApiKey: process.env.NEXT_PUBLIC_ARCGIS_API_KEY,
  arcgisStyle: process.env.NEXT_PUBLIC_ARCGIS_BASEMAP_STYLE,
};
