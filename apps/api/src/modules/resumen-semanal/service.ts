import type { SemanaResumenDto } from '@campos/shared/resumen-semanal';
import { and, count, eq, gte, lte } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { novedades } from '../../db/schema';
import { AppError } from '../../http/errors';
import { hoyAr } from '../clima/series';
import { listLluvias } from '../lluvias/service';

/** Semanas hacia atrás que se ofrecen (la actual + las anteriores). */
export const SEMANAS = 8;

const DAY = 86_400_000;
const parse = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const fmt = (d: Date) => d.toISOString().slice(0, 10);
const sumarDias = (ymd: string, n: number) => fmt(new Date(parse(ymd).getTime() + n * DAY));

/** Lunes de la semana (lunes a domingo) que contiene `ymd`. */
export function lunesDe(ymd: string): string {
  const dow = parse(ymd).getUTCDay(); // 0 = domingo
  return sumarDias(ymd, -((dow + 6) % 7));
}

export interface Semana {
  desde: string;
  hasta: string;
  completa: boolean;
}

/** Semana lunes-domingo; `hasta` se recorta a hoy si la semana no terminó. */
export function semanaDe(lunes: string, hoy: string): Semana {
  const domingo = sumarDias(lunes, 6);
  return { desde: lunes, hasta: domingo <= hoy ? domingo : hoy, completa: domingo <= hoy };
}

/** La actual y las anteriores, de la más nueva a la más vieja. */
export function ultimasSemanas(now: Date, n = SEMANAS): Semana[] {
  const hoy = hoyAr(now);
  const actual = lunesDe(hoy);
  return Array.from({ length: n }, (_, i) => semanaDe(sumarDias(actual, -7 * i), hoy));
}

/** Última semana completa (la que cierra el domingo pasado). */
export function ultimaSemanaCompleta(now: Date): Semana {
  const hoy = hoyAr(now);
  return semanaDe(sumarDias(lunesDe(hoy), -7), hoy);
}

/** Valida el `?semana=`: debe ser un lunes, no futuro y dentro de las semanas ofrecidas. */
export function resolverSemana(semana: string | undefined, now: Date): Semana {
  if (!semana) return ultimaSemanaCompleta(now);
  const f = parse(semana);
  if (Number.isNaN(f.getTime()) || fmt(f) !== semana || f.getUTCDay() !== 1) {
    throw new AppError('invalid_semana', 400, 'La semana debe ser un lunes válido');
  }
  const ok = ultimasSemanas(now).find((s) => s.desde === semana);
  if (!ok) throw new AppError('invalid_semana', 400, 'Semana fuera de rango');
  return ok;
}

export async function resumenDeSemana(
  db: DbOrTx,
  campoId: string,
  s: Semana,
): Promise<SemanaResumenDto> {
  const rows = await listLluvias(db, campoId, { desde: s.desde, hasta: s.hasta });
  const [nov] = await db
    .select({ n: count() })
    .from(novedades)
    .where(
      and(
        eq(novedades.campoId, campoId),
        gte(novedades.fecha, s.desde),
        lte(novedades.fecha, s.hasta),
      ),
    );
  const mm = Math.round(rows.reduce((a, r) => a + r.mm, 0) * 10) / 10;
  const dias = new Set(rows.filter((r) => r.mm > 0).map((r) => r.fecha)).size;
  return { ...s, mm, diasConLluvia: dias, novedades: nov?.n ?? 0 };
}
