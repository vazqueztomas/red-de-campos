export interface Bbox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

// Bounding boxes aproximados (MVP): alcanzan para rechazar puntos claramente fuera del país.
export const COUNTRY_BBOX: Record<string, Bbox> = {
  AR: { minLat: -55.1, maxLat: -21.7, minLng: -73.6, maxLng: -53.6 },
  UY: { minLat: -35.0, maxLat: -30.0, minLng: -58.5, maxLng: -53.0 },
  PY: { minLat: -27.7, maxLat: -19.2, minLng: -62.7, maxLng: -54.2 },
};

export function isInsideCountry(countryCode: string, lat: number, lng: number): boolean {
  const b = COUNTRY_BBOX[countryCode];
  if (!b) return false;
  return lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}
