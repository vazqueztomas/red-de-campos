import type { LatLng } from '@campos/shared/campos';

export const JITTER_MIN_M = 1000;
export const JITTER_MAX_M = 3000;
// Margen para que, medida con la distancia esferoidal de PostGIS, siempre quede dentro de [1 km, 3 km].
const MARGIN_M = 5;

/**
 * Desplaza un punto a una distancia uniforme entre 1 y 3 km, en un rumbo aleatorio.
 * Se calcula UNA vez al crear el campo y se guarda (fijo): repetir la consulta no permite triangular.
 * `rng` devuelve [0, 1); se inyecta para poder testearlo.
 */
export function jitter(point: LatLng, rng: () => number): LatLng {
  const lo = JITTER_MIN_M + MARGIN_M;
  const hi = JITTER_MAX_M - MARGIN_M;
  const distance = lo + rng() * (hi - lo);
  const bearing = rng() * 2 * Math.PI;
  const phi = (point.lat * Math.PI) / 180;
  // Metros por grado en WGS84 (series estándar); coherente con el cálculo geodésico de PostGIS.
  const mPerDegLat = 111132.954 - 559.822 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
  const mPerDegLng =
    111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi) + 0.118 * Math.cos(5 * phi);
  return {
    lat: point.lat + (distance * Math.cos(bearing)) / mPerDegLat,
    lng: point.lng + (distance * Math.sin(bearing)) / mPerDegLng,
  };
}
