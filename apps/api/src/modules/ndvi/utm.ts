/** Proyección UTM (WGS84) directa, serie de Krüger: error de milímetros dentro de la zona. */
const A = 6378137;
const F = 1 / 298.257223563;
const K0 = 0.9996;
const N = F / (2 - F);
const RADIO = (A / (1 + N)) * (1 + N ** 2 / 4 + N ** 4 / 64);
const ALPHA = [
  N / 2 - (2 * N ** 2) / 3 + (5 * N ** 3) / 16,
  (13 * N ** 2) / 48 - (3 * N ** 3) / 5,
  (61 * N ** 3) / 240,
];

export interface ZonaUtm {
  zona: number;
  sur: boolean;
}

/** `32720` → zona 20 sur; `32614` → zona 14 norte. Otro código → null. */
export function zonaDeEpsg(epsg: number): ZonaUtm | null {
  if (epsg >= 32601 && epsg <= 32660) return { zona: epsg - 32600, sur: false };
  if (epsg >= 32701 && epsg <= 32760) return { zona: epsg - 32700, sur: true };
  return null;
}

export function lngLatAUtm(lng: number, lat: number, { zona, sur }: ZonaUtm): [number, number] {
  const lng0 = (((zona - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const phi = (lat * Math.PI) / 180;
  const dl = (lng * Math.PI) / 180 - lng0;
  const k = (2 * Math.sqrt(N)) / (1 + N);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - k * Math.atanh(k * Math.sin(phi)));
  const xi0 = Math.atan2(t, Math.cos(dl));
  const eta0 = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let xi = xi0;
  let eta = eta0;
  ALPHA.forEach((a, i) => {
    const j = 2 * (i + 1);
    xi += a * Math.sin(j * xi0) * Math.cosh(j * eta0);
    eta += a * Math.cos(j * xi0) * Math.sinh(j * eta0);
  });
  return [500000 + K0 * RADIO * eta, K0 * RADIO * xi + (sur ? 10000000 : 0)];
}

const BETA = [
  N / 2 - (2 * N ** 2) / 3 + (37 * N ** 3) / 96,
  N ** 2 / 48 + N ** 3 / 15,
  (17 * N ** 3) / 480,
];
const DELTA = [
  2 * N - (2 * N ** 2) / 3 - 2 * N ** 3,
  (7 * N ** 2) / 3 - (8 * N ** 3) / 5,
  (56 * N ** 3) / 15,
];

/** Inversa de `lngLatAUtm` (misma serie de Krüger): devuelve [lng, lat]. */
export function utmALngLat(x: number, y: number, { zona, sur }: ZonaUtm): [number, number] {
  const lng0 = (((zona - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const xi = (sur ? y - 10000000 : y) / (K0 * RADIO);
  const eta = (x - 500000) / (K0 * RADIO);
  let xi1 = xi;
  let eta1 = eta;
  BETA.forEach((b, i) => {
    const j = 2 * (i + 1);
    xi1 -= b * Math.sin(j * xi) * Math.cosh(j * eta);
    eta1 -= b * Math.cos(j * xi) * Math.sinh(j * eta);
  });
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
  let phi = chi;
  DELTA.forEach((d, i) => {
    phi += d * Math.sin(2 * (i + 1) * chi);
  });
  const lam = lng0 + Math.atan2(Math.sinh(eta1), Math.cos(xi1));
  return [(lam * 180) / Math.PI, (phi * 180) / Math.PI];
}
