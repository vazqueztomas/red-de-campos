/** Fecha local de hoy como `YYYY-MM-DD` (la que ve el usuario en el campo, no la UTC). */
export function hoyISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Número desde un texto con coma o punto decimal; `null` si está vacío, `NaN` si no es válido. */
export function parseNum(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (s === '') return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

export function isFechaValida(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const R = 6378137;

/** Superficie (ha) de un anillo [lng, lat][] por el método esférico de Chamberlain-Duquette. */
export function ringAreaHa(ring: number[][]): number {
  if (ring.length < 4) return 0;
  const rad = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lng1, lat1] = ring[i] as [number, number];
    const [lng2, lat2] = ring[i + 1] as [number, number];
    sum += (lng2 - lng1) * rad * (2 + Math.sin(lat1 * rad) + Math.sin(lat2 * rad));
  }
  return Math.abs((sum * R * R) / 2) / 10000;
}

/** Campaña agrícola por defecto de hoy (inicio en julio, como AR). */
export function campanaDefault(now: Date = new Date()): string {
  const y = now.getFullYear();
  const start = now.getMonth() + 1 >= 7 ? y : y - 1;
  return `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
}
