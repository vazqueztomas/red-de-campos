import { campanaDe } from '@campos/shared/campana';
import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { campos, countries, lluviaAcumulados, lluvias } from '../../db/schema';
import { AppError } from '../../http/errors';

type PeriodoTipo = 'mes' | 'campana' | 'anio';

interface Periodo {
  tipo: PeriodoTipo;
  periodo: string;
  /** Inclusive. */
  desde: string;
  /** Exclusive. */
  hasta: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number) => `${y}-${pad(m)}-01`;

function addMonths(y: number, m: number, n: number): [number, number] {
  const idx = y * 12 + (m - 1) + n;
  return [Math.floor(idx / 12), (idx % 12) + 1];
}

/** Año de inicio de la campaña a partir de su etiqueta (`2025/26` → 2025, `2026` → 2026). */
function campanaStartYear(campana: string): number {
  return Number.parseInt(campana.slice(0, 4), 10);
}

function periodosDe(fecha: string, startMonth: number): Periodo[] {
  const y = Number.parseInt(fecha.slice(0, 4), 10);
  const m = Number.parseInt(fecha.slice(5, 7), 10);
  const [ny, nm] = addMonths(y, m, 1);
  const campana = campanaDe(fecha, startMonth);
  const cy = campanaStartYear(campana);
  const [ey, em] = addMonths(cy, startMonth, 12);
  return [
    { tipo: 'mes', periodo: `${y}-${pad(m)}`, desde: ymd(y, m), hasta: ymd(ny, nm) },
    { tipo: 'campana', periodo: campana, desde: ymd(cy, startMonth), hasta: ymd(ey, em) },
    { tipo: 'anio', periodo: String(y), desde: ymd(y, 1), hasta: ymd(y + 1, 1) },
  ];
}

/** Mes de inicio de campaña del país del campo. */
export async function getCampaignStartMonth(db: DbOrTx, campoId: string): Promise<number> {
  const [row] = await db
    .select({ m: countries.campaignStartMonth })
    .from(campos)
    .innerJoin(countries, eq(countries.code, campos.countryCode))
    .where(eq(campos.id, campoId));
  if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
  return row.m;
}

/**
 * Recalcula con SUM/COUNT SOLO los períodos de mes, campaña y año que tocan las `fechas`
 * (las del estado viejo y nuevo) para ese pluviómetro (null = lluvias sin pluviómetro) y hace
 * upsert en `lluvia_acumulados`. Un período que queda sin lluvias se guarda en 0.
 * Se llama dentro de la transacción que modificó las lluvias.
 */
export async function recalcularAcumulados(
  tx: DbOrTx,
  campoId: string,
  pluviometroId: string | null,
  fechas: Array<string | null | undefined>,
  startMonth?: number,
): Promise<void> {
  const sm = startMonth ?? (await getCampaignStartMonth(tx, campoId));
  const periodos = new Map<string, Periodo>();
  for (const f of new Set(fechas)) {
    if (!f) continue;
    for (const p of periodosDe(f, sm)) periodos.set(`${p.tipo}:${p.periodo}`, p);
  }

  for (const p of periodos.values()) {
    const [agg] = await tx
      .select({
        total: sql<number>`COALESCE(SUM(${lluvias.mm}), 0)::float8`,
        dias: sql<number>`COUNT(*)::int`,
      })
      .from(lluvias)
      .where(
        and(
          eq(lluvias.campoId, campoId),
          pluviometroId ? eq(lluvias.pluviometroId, pluviometroId) : isNull(lluvias.pluviometroId),
          gte(lluvias.fecha, p.desde),
          lt(lluvias.fecha, p.hasta),
        ),
      );
    // El índice único usa COALESCE(pluviometro_id, nil): Drizzle no lo expresa como target.
    await tx.execute(sql`
      INSERT INTO lluvia_acumulados
        (campo_id, pluviometro_id, periodo_tipo, periodo, mm_total, dias_con_lluvia)
      VALUES
        (${campoId}, ${pluviometroId}, ${p.tipo}, ${p.periodo}, ${agg!.total}, ${agg!.dias})
      ON CONFLICT (campo_id, COALESCE(pluviometro_id, '00000000-0000-0000-0000-000000000000'::uuid), periodo_tipo, periodo)
      DO UPDATE SET mm_total = EXCLUDED.mm_total,
                    dias_con_lluvia = EXCLUDED.dias_con_lluvia,
                    updated_at = now()
    `);
  }
}

export interface AcumuladoPeriodo {
  periodo: string;
  mmTotal: number;
  diasConLluvia: number;
}

export interface AcumuladosCampana {
  campana: string;
  pluviometroId: string | null;
  total: { mmTotal: number; diasConLluvia: number };
  /** Siempre 12, en orden cronológico desde el mes de inicio de campaña. */
  meses: AcumuladoPeriodo[];
}

/** Valida la etiqueta contra el mes de inicio del país (`2025/26` con inicio en julio; `2026` con enero). */
export function parseCampana(campana: string, startMonth: number): number {
  const m = /^(\d{4})(?:\/(\d{2}))?$/.exec(campana);
  const year = m ? Number.parseInt(m[1]!, 10) : Number.NaN;
  const ok =
    m &&
    (startMonth === 1
      ? m[2] === undefined
      : m[2] !== undefined && Number.parseInt(m[2], 10) === (year + 1) % 100);
  if (!ok) throw new AppError('invalid_campana', 400, 'Campaña inválida para el país del campo');
  return year;
}

/** Los 12 períodos `YYYY-MM` de una campaña. */
function mesesDeCampana(startYear: number, startMonth: number): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const [y, m] = addMonths(startYear, startMonth, i);
    return `${y}-${pad(m)}`;
  });
}

type Row = { pluviometroId: string | null; periodoTipo: PeriodoTipo; periodo: string } & {
  mmTotal: number;
  diasConLluvia: number;
};

function armar(
  rows: Row[],
  campana: string,
  pluviometroId: string | null,
  meses: string[],
): AcumuladosCampana {
  const mine = rows.filter((r) => r.pluviometroId === pluviometroId);
  const total = mine.find((r) => r.periodoTipo === 'campana' && r.periodo === campana);
  return {
    campana,
    pluviometroId,
    total: { mmTotal: total?.mmTotal ?? 0, diasConLluvia: total?.diasConLluvia ?? 0 },
    meses: meses.map((periodo) => {
      const r = mine.find((x) => x.periodoTipo === 'mes' && x.periodo === periodo);
      return { periodo, mmTotal: r?.mmTotal ?? 0, diasConLluvia: r?.diasConLluvia ?? 0 };
    }),
  };
}

async function leerFilas(db: DbOrTx, campoId: string, campana: string, meses: string[]) {
  const rows = await db
    .select({
      pluviometroId: lluviaAcumulados.pluviometroId,
      periodoTipo: lluviaAcumulados.periodoTipo,
      periodo: lluviaAcumulados.periodo,
      mmTotal: lluviaAcumulados.mmTotal,
      diasConLluvia: lluviaAcumulados.diasConLluvia,
    })
    .from(lluviaAcumulados)
    .where(eq(lluviaAcumulados.campoId, campoId));
  const wanted = new Set([campana, ...meses]);
  return rows.filter((r) => wanted.has(r.periodo)) as Row[];
}

/**
 * Acumulado de una campaña (total + 12 meses) de UN pluviómetro (`null` = lluvias del campo sin
 * pluviómetro). Lee los totales precalculados; no suma pluviómetros entre sí.
 */
export async function getAcumuladosCampana(
  db: DbOrTx,
  campoId: string,
  campana: string,
  pluviometroId: string | null = null,
): Promise<AcumuladosCampana> {
  const sm = await getCampaignStartMonth(db, campoId);
  const meses = mesesDeCampana(parseCampana(campana, sm), sm);
  const rows = await leerFilas(db, campoId, campana, meses);
  return armar(rows, campana, pluviometroId, meses);
}

/** Igual que `getAcumuladosCampana`, una serie por cada pluviómetro con datos (y siempre la del campo sin pluviómetro). */
export async function getAcumuladosCampanaPorPluviometro(
  db: DbOrTx,
  campoId: string,
  campana: string,
): Promise<AcumuladosCampana[]> {
  const sm = await getCampaignStartMonth(db, campoId);
  const meses = mesesDeCampana(parseCampana(campana, sm), sm);
  const rows = await leerFilas(db, campoId, campana, meses);
  // La serie "sin pluviómetro" solo aparece si tiene filas (o si es la única serie).
  const ids = new Set<string | null>(rows.map((r) => r.pluviometroId));
  if (ids.size === 0) ids.add(null);
  return [...ids].map((id) => armar(rows, campana, id, meses));
}

/** Campaña vigente en `now` para el campo. */
export async function campanaActual(db: DbOrTx, campoId: string, now: Date): Promise<string> {
  return campanaDe(now, await getCampaignStartMonth(db, campoId));
}
