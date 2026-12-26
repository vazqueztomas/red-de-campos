/**
 * Proveedores de teselas del mapa base y de la vista satelital.
 *
 * Producción: ArcGIS Location Platform (Esri). Con `NEXT_PUBLIC_ARCGIS_API_KEY` se usan el
 * Static Basemap Tiles service (raster 512 px, estilo configurable) y World Imagery para el
 * satélite. Cuenta gratis sin tarjeta: 2M teselas por mes; con pago por uso apagado (default)
 * Esri corta el servicio al pasarse en vez de cobrar.
 *
 * Prioridad: URL propia por env (`NEXT_PUBLIC_MAP_TILES_URL`, `NEXT_PUBLIC_MAP_SATELLITE_TILES_URL`)
 * > ArcGIS con clave > fallback de desarrollo (OSM y World Imagery público), que NO sirve para
 * tráfico de producción.
 */

export interface RasterProvider {
  tiles: string[];
  tileSize: number;
  maxzoom: number;
  /** Atribución inicial (HTML). */
  attribution: string;
  /**
   * Metadatos del servicio con `copyrightText`. Esri pide leer la atribución de datos de ahí en
   * vez de fijarla en el código (ver `attribution.ts`).
   */
  metadataUrl?: string;
}

export type MapProviderId = 'custom' | 'arcgis' | 'dev';

export interface MapProviders {
  provider: MapProviderId;
  base: RasterProvider;
  satellite: RasterProvider;
  /**
   * Capas transparentes de referencia (rutas y nombres) que se dibujan sobre el satélite, en
   * orden. Vacío con una URL satelital propia (se asume que ya trae sus rutas).
   */
  satelliteOverlays: RasterProvider[];
}

export interface MapEnv {
  tilesUrl?: string;
  tilesAttribution?: string;
  tilesMaxZoom?: string;
  tileSize?: string;
  satelliteUrl?: string;
  satelliteAttribution?: string;
  arcgisApiKey?: string;
  arcgisStyle?: string;
}

export const POWERED_BY_ESRI = 'Powered by <a href="https://www.esri.com">Esri</a>';
export const ARCGIS_STATIC_TILES =
  'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1';
export const ARCGIS_IMAGERY =
  'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer';
/** Estilo por defecto: `arcgis/outdoor` (relieve, caminos rurales y agua; útil en el campo). */
export const DEFAULT_ARCGIS_STYLE = 'arcgis/outdoor';

const ARCGIS_REFERENCE = 'Reference';
const ESRI_DEV_SERVER = 'https://server.arcgisonline.com/ArcGIS/rest/services';

const OSM_DEV_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const ESRI_DEV_IMAGERY =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const BASEMAP_ATTRIBUTION = `${POWERED_BY_ESRI} | Esri, TomTom, Garmin, FAO, NOAA, USGS, &copy; OpenStreetMap contributors, and the GIS User Community`;
const IMAGERY_ATTRIBUTION = `${POWERED_BY_ESRI} | Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community`;

/** Un string vacío (variable definida sin valor en Vercel o Docker) cuenta como ausente. */
function val(v: string | undefined): string | undefined {
  const s = v?.trim();
  return s ? s : undefined;
}

function num(v: string | undefined, fallback: number): number {
  const n = Number(val(v));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function resolveMapProviders(env: MapEnv): MapProviders {
  const key = val(env.arcgisApiKey);
  const token = key ? `?token=${encodeURIComponent(key)}` : '';
  const style = val(env.arcgisStyle) ?? DEFAULT_ARCGIS_STYLE;

  const customBase = val(env.tilesUrl);
  let base: RasterProvider;
  if (customBase) {
    base = {
      tiles: [customBase],
      tileSize: num(env.tileSize, 256),
      maxzoom: num(env.tilesMaxZoom, 19),
      attribution: val(env.tilesAttribution) ?? '',
    };
  } else if (key) {
    base = {
      tiles: [`${ARCGIS_STATIC_TILES}/${style}/static/tile/{z}/{y}/{x}${token}`],
      tileSize: 512,
      maxzoom: 19,
      attribution: BASEMAP_ATTRIBUTION,
      metadataUrl: `${ARCGIS_STATIC_TILES}/${style}/static${token}`,
    };
  } else {
    base = { tiles: [OSM_DEV_TILES], tileSize: 256, maxzoom: 19, attribution: OSM_ATTRIBUTION };
  }

  const customSat = val(env.satelliteUrl);
  let satellite: RasterProvider;
  if (customSat) {
    satellite = {
      tiles: [customSat],
      tileSize: 256,
      maxzoom: 19,
      attribution: val(env.satelliteAttribution) ?? '',
    };
  } else if (key) {
    satellite = {
      tiles: [`${ARCGIS_IMAGERY}/tile/{z}/{y}/{x}${token}`],
      tileSize: 256,
      maxzoom: 19,
      attribution: IMAGERY_ATTRIBUTION,
      metadataUrl: `${ARCGIS_IMAGERY}${token ? `${token}&` : '?'}f=json`,
    };
  } else {
    satellite = {
      tiles: [ESRI_DEV_IMAGERY],
      tileSize: 256,
      maxzoom: 19,
      attribution: IMAGERY_ATTRIBUTION,
    };
  }

  // Rutas (World_Transportation) y nombres de lugares/límites sobre el satélite. Esri las dibuja
  // más detalladas a medida que se acerca el zoom.
  const overlayBase = key
    ? `https://ibasemaps-api.arcgis.com/arcgis/rest/services/${ARCGIS_REFERENCE}`
    : `${ESRI_DEV_SERVER}/${ARCGIS_REFERENCE}`;
  const overlay = (service: string): RasterProvider => ({
    tiles: [`${overlayBase}/${service}/MapServer/tile/{z}/{y}/{x}${token}`],
    tileSize: 256,
    maxzoom: 19,
    attribution: IMAGERY_ATTRIBUTION,
  });
  const satelliteOverlays = customSat
    ? []
    : [overlay('World_Transportation'), overlay('World_Boundaries_and_Places')];

  return {
    provider: customBase ? 'custom' : key ? 'arcgis' : 'dev',
    base,
    satellite,
    satelliteOverlays,
  };
}
