/**
 * Base de la API vista desde el navegador. Por defecto `/api`, que Next reescribe a la API
 * (ver `next.config.ts`): así cookie y header CSRF son same-origin y no hace falta CORS.
 */
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

/**
 * Proveedor de teselas del mapa base. PENDIENTE: elegir el proveedor definitivo
 * (MapTiler, Protomaps, etc.). Por defecto OSM raster, SOLO para desarrollo: la política de uso
 * de tile.openstreetmap.org no admite tráfico de producción.
 */
export const MAP_TILES_URL =
  process.env.NEXT_PUBLIC_MAP_TILES_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const MAP_TILES_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILES_ATTRIBUTION ??
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const MAP_TILES_MAX_ZOOM = Number(process.env.NEXT_PUBLIC_MAP_TILES_MAX_ZOOM ?? 19);
export const MAP_TILE_SIZE = Number(process.env.NEXT_PUBLIC_MAP_TILE_SIZE ?? 256);
