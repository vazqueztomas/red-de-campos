import { campanaDe } from '@campos/shared/campana';
import type { CompararCampana, CompararMes, CompararNormal } from '@campos/shared/comparar';
import { addDays, addYears, type DiaCombinado, esEstimado, lluviaDelDia } from '../clima/series';

const pad = (n: number) => String(n).padStart(2, '0');
const r1 = (v: number) => Math.round(v * 10) / 10;

export type DiasMap = Map<string, DiaCombinado>;

/** Primer y último día (inclusive) de la campaña `2025/26` (o `2026` si empieza en enero). */
export function rangoCampana(campana: string, startMonth: number) {
  const y = Number.parseInt(campana.slice(0, 4), 10);
  const desde = `${y}-${pad(startMonth)}-01`;
  return { desde, hasta: addDays(addYears(desde, 1), -1) };
}

/** Etiqueta de la campaña `n` años antes (o después, con n negativo) de la dada. */
export function campanaDesplazada(campana: string, n: number, startMonth: number): string {
  const { desde } = rangoCampana(campana, startMonth);
  return campanaDe(addYears(desde, -n), startMonth);
}

/** Los 12 meses `YYYY-MM` de la campaña, desde su inicio. */
export function mesesDe(campana: string, startMonth: number): string[] {
  const y = Number.parseInt(campana.slice(0, 4), 10);
  return Array.from({ length: 12 }, (_, i) => {
    const idx = y * 12 + (startMonth - 1) + i;
    return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
  });
}

/** Lluvia de una campaña: totales, mensual y acumulado diario hasta hoy. */
export function calcCampana(
  campana: string,
  dias: DiasMap,
  startMonth: number,
  hoy: string,
): CompararCampana {
  const { desde, hasta } = rangoCampana(campana, startMonth);
  const fin = hoy < hasta ? hoy : hasta;
  const porMes = new Map<string, number | null>(mesesDe(campana, startMonth).map((m) => [m, null]));
  const acumulado: number[] = [];
  let total = 0;
  let conDato = 0;
  let estimados = 0;
  let conLluvia = 0;
  for (let f = desde; f <= fin; f = addDays(f, 1)) {
    const d = dias.get(f);
    const mm = d ? lluviaDelDia(d) : null;
    if (d && mm != null) {
      conDato++;
      total += mm;
      if (mm > 0) conLluvia++;
      if (esEstimado(d)) estimados++;
      const k = f.slice(0, 7);
      porMes.set(k, (porMes.get(k) ?? 0) + mm);
    }
    acumulado.push(r1(total));
  }
  const mensual: CompararMes[] = [...porMes].map(([mes, mm]) => ({
    mes,
    mm: mm == null ? null : r1(mm),
  }));
  return {
    campana,
    desde,
    hasta,
    parcial: hoy < hasta,
    totalMm: conDato ? r1(total) : null,
    diasConLluvia: conLluvia,
    diasConDato: conDato,
    diasEstimados: estimados,
    mensual,
    acumulado,
  };
}

/**
 * Promedio de las campañas completas de `candidatas` usando SOLO la estimación satelital (lo
 * cargado a mano no existe para años viejos). Cuenta una campaña si tiene ≥90 % de los días.
 * Con menos de 3 campañas devuelve null.
 */
export function calcNormal(
  candidatas: string[],
  dias: DiasMap,
  startMonth: number,
  hoy: string,
): CompararNormal | null {
  const meses: Array<number[]> = Array.from({ length: 12 }, () => []);
  const totales: number[] = [];
  for (const c of candidatas) {
    const { desde, hasta } = rangoCampana(c, startMonth);
    if (hasta >= hoy) continue;
    const base = mesesDe(c, startMonth);
    const sumas = new Map(base.map((m) => [m, 0]));
    let cubiertos = 0;
    let largo = 0;
    for (let f = desde; f <= hasta; f = addDays(f, 1)) {
      largo++;
      const v = dias.get(f)?.estimadaMm;
      if (v != null) {
        cubiertos++;
        sumas.set(f.slice(0, 7), (sumas.get(f.slice(0, 7)) ?? 0) + v);
      }
    }
    if (cubiertos < largo * 0.9) continue;
    base.forEach((m, i) => {
      meses[i].push(sumas.get(m) ?? 0);
    });
    totales.push([...sumas.values()].reduce((a, b) => a + b, 0));
  }
  if (totales.length < 3) return null;
  const avg = (xs: number[]) => r1(xs.reduce((a, b) => a + b, 0) / xs.length);
  return { campanas: totales.length, totalMm: avg(totales), mensual: meses.map(avg) };
}

/** mm entre siembra y cosecha (cortado en hoy). null si faltan fechas o hay menos de 80 % de datos. */
export function calcCiclo(
  siembra: string | null,
  cosecha: string | null,
  dias: DiasMap,
  hoy: string,
): { mm: number | null; estimado: boolean } {
  if (!siembra || !cosecha || cosecha < siembra || siembra > hoy) {
    return { mm: null, estimado: false };
  }
  const fin = cosecha < hoy ? cosecha : hoy;
  let total = 0;
  let largo = 0;
  let conDato = 0;
  let estimado = false;
  for (let f = siembra; f <= fin; f = addDays(f, 1)) {
    largo++;
    const d = dias.get(f);
    const mm = d ? lluviaDelDia(d) : null;
    if (d && mm != null) {
      conDato++;
      total += mm;
      if (esEstimado(d)) estimado = true;
    }
  }
  if (conDato < largo * 0.8) return { mm: null, estimado: false };
  return { mm: r1(total), estimado };
}
