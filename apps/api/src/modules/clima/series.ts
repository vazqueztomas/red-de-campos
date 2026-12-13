import { campanaDe } from '@campos/shared/campana';
import type { Agrupacion, ClimaPeriodo } from '@campos/shared/clima';

/** Fechas `YYYY-MM-DD` en UTC (sin hora). */
export function addDays(fecha: string, n: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function addYears(fecha: string, n: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  // 29/2 en un año no bisiesto → 28/2.
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return `${y + n}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export function diffDays(a: string, b: string): number {
  return Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

/** Fecha de hoy en Argentina (UTC−3, sin horario de verano). */
export function hoyAr(now: Date): string {
  return new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Un día con la estimación satelital y lo cargado en pluviómetros (promedio de los del campo). */
export interface DiaCombinado {
  fecha: string;
  estimadaMm: number | null;
  pluviometroMm: number | null;
  tmax: number | null;
  tmin: number | null;
  humedadSuperficial: number | null;
  humedadRaices: number | null;
}

/** Lluvia del día: manda el pluviómetro; si no hay carga, la estimación. */
export const lluviaDelDia = (d: DiaCombinado) => d.pluviometroMm ?? d.estimadaMm;
export const esEstimado = (d: DiaCombinado) => d.pluviometroMm == null && d.estimadaMm != null;

/** Lunes de la semana (ISO) de la fecha. */
export function lunesDe(fecha: string): string {
  const dow = new Date(`${fecha}T00:00:00Z`).getUTCDay(); // 0 = domingo
  return addDays(fecha, -((dow + 6) % 7));
}

function claveDe(fecha: string, modo: Agrupacion, campaignStartMonth: number): string {
  switch (modo) {
    case 'dia':
      return fecha;
    case 'semana':
      return lunesDe(fecha);
    case 'mes':
      return fecha.slice(0, 7);
    case 'campana':
      return campanaDe(fecha, campaignStartMonth);
  }
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function sumOrNull(vals: Array<number | null>): number | null {
  const xs = vals.filter((v): v is number => v != null);
  return xs.length ? r1(xs.reduce((a, b) => a + b, 0)) : null;
}

function avgOrNull(vals: Array<number | null>, round: (v: number) => number): number | null {
  const xs = vals.filter((v): v is number => v != null);
  return xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

/** Agrupa días consecutivos (ordenados) por día, semana, mes o campaña. */
export function agrupar(
  dias: DiaCombinado[],
  modo: Agrupacion,
  campaignStartMonth: number,
  incluyePluviometros: boolean,
): ClimaPeriodo[] {
  const grupos = new Map<string, DiaCombinado[]>();
  for (const d of dias) {
    const k = claveDe(d.fecha, modo, campaignStartMonth);
    const g = grupos.get(k);
    if (g) g.push(d);
    else grupos.set(k, [d]);
  }
  return [...grupos].map(([periodo, ds]) => ({
    periodo,
    desde: ds[0].fecha,
    hasta: ds[ds.length - 1].fecha,
    lluviaMm: sumOrNull(ds.map(lluviaDelDia)),
    lluviaPluviometroMm: incluyePluviometros ? sumOrNull(ds.map((d) => d.pluviometroMm)) : null,
    lluviaEstimadaMm: sumOrNull(ds.map((d) => d.estimadaMm)),
    diasPluviometro: ds.filter((d) => d.pluviometroMm != null).length,
    diasEstimados: ds.filter(esEstimado).length,
    tmaxProm: avgOrNull(
      ds.map((d) => d.tmax),
      r1,
    ),
    tminProm: avgOrNull(
      ds.map((d) => d.tmin),
      r1,
    ),
    humedadSuperficialProm: avgOrNull(
      ds.map((d) => d.humedadSuperficial),
      r3,
    ),
    humedadRaicesProm: avgOrNull(
      ds.map((d) => d.humedadRaices),
      r3,
    ),
  }));
}

/** Suma de lluvia combinada en [desde, hasta] y cuántos días salieron de la estimación. */
export function ventana(dias: Map<string, DiaCombinado>, desde: string, hasta: string) {
  const vals: Array<number | null> = [];
  let estimados = 0;
  for (let f = desde; f <= hasta; f = addDays(f, 1)) {
    const d = dias.get(f);
    if (!d) continue;
    vals.push(lluviaDelDia(d));
    if (esEstimado(d)) estimados++;
  }
  return { lluviaMm: sumOrNull(vals), diasEstimados: estimados };
}
