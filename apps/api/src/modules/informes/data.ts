import { campanaDe } from '@campos/shared/campana';
import type { InformeSeccion } from '@campos/shared/informes';
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { analisisSuelo, cultivosCampana, novedades, users } from '../../db/schema';
import { AppError } from '../../http/errors';
import { getCampoRow } from '../campos/queries';
import { getCampaignStartMonth, parseCampana } from '../lluvias/acumulados';
import { listLluvias, listPluviometros } from '../lluvias/service';
import { listLotes } from '../lotes/queries';

/** Tope de filas por sección: el informe es un resumen, no un volcado de la base. */
export const MAX_FILAS = 20_000;

export interface Periodo {
  desde: string;
  hasta: string;
  /** Etiqueta de campaña si el período es una campaña completa. */
  campana: string | null;
}

export interface SerieLluvia {
  pluviometro: string;
  totalMm: number;
  dias: number;
  meses: { periodo: string; mm: number; dias: number }[];
}

export interface InformeData {
  emitidoAt: string;
  emitidoPor: string;
  esDemo: boolean;
  periodo: Periodo;
  secciones: InformeSeccion[];
  campo: {
    nombre: string;
    localidad: string;
    provincia: string | null;
    partido: string | null;
    pais: string;
    superficieHa: number;
    responsable: string | null;
  };
  lluvias?: {
    series: SerieLluvia[];
    filas: { fecha: string; pluviometro: string; mm: number; nota: string | null }[];
    truncado: boolean;
  };
  cultivos?: {
    filas: {
      campana: string;
      lote: string;
      cultivo: string;
      siembra: string | null;
      cosecha: string | null;
      rindeKgHa: number | null;
    }[];
    lotes: {
      lote: string;
      superficieHa: number | null;
      tipoSuelo: string | null;
      serieSuelo: string | null;
      aptitud: string | null;
    }[];
  };
  suelo?: {
    filas: {
      fecha: string;
      lote: string;
      profundidad: string | null;
      laboratorio: string | null;
      ph: number | null;
      moPct: number | null;
      pPpm: number | null;
      nNitratosPpm: number | null;
      otros: string | null;
    }[];
  };
  novedades?: {
    filas: { fecha: string; lote: string | null; autor: string; texto: string }[];
    truncado: boolean;
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Fechas de inicio y fin de una campaña (`2025/26` con inicio en julio → 2025-07-01 a 2026-06-30). */
export function rangoDeCampana(
  campana: string,
  startMonth: number,
): { desde: string; hasta: string } {
  const y = parseCampana(campana, startMonth);
  const desde = ymd(y, startMonth, 1);
  // Último día del mes anterior al inicio, un año después.
  const finY = startMonth === 1 ? y : y + 1;
  const finM = startMonth === 1 ? 12 : startMonth - 1;
  const hasta = ymd(finY, finM, new Date(Date.UTC(finY, finM, 0)).getUTCDate());
  return { desde, hasta };
}

export async function resolverPeriodo(
  db: DbOrTx,
  campoId: string,
  q: { campana?: string; desde?: string; hasta?: string },
  now: Date,
): Promise<Periodo> {
  if (q.desde && q.hasta) {
    const a = new Date(`${q.desde}T00:00:00Z`);
    const b = new Date(`${q.hasta}T00:00:00Z`);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) {
      throw new AppError('invalid_periodo', 400, 'Fecha inválida');
    }
    return { desde: q.desde, hasta: q.hasta, campana: null };
  }
  const sm = await getCampaignStartMonth(db, campoId);
  const hoy = campanaDe(now, sm);
  const campana =
    q.campana === 'anterior'
      ? // Un año atrás desde el día 1 del mes (evita el 29/02).
        campanaDe(new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), 1)), sm)
      : q.campana && q.campana !== 'actual'
        ? q.campana
        : hoy;
  return { ...rangoDeCampana(campana, sm), campana };
}

/** Campañas (etiquetas) que toca el período, para filtrar cultivos. */
function campanasDelPeriodo(p: Periodo, sm: number): string[] {
  const out = new Set<string>();
  const d = new Date(`${p.desde}T00:00:00Z`);
  const fin = new Date(`${p.hasta}T00:00:00Z`);
  d.setUTCDate(1);
  while (d <= fin) {
    out.add(campanaDe(d, sm));
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  out.add(campanaDe(fin, sm));
  return [...out];
}

function mesesEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  const d = new Date(`${desde.slice(0, 7)}-01T00:00:00Z`);
  const fin = new Date(`${hasta.slice(0, 7)}-01T00:00:00Z`);
  while (d <= fin && out.length < 240) {
    out.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

export async function armarInforme(
  db: DbOrTx,
  opts: {
    campoId: string;
    secciones: InformeSeccion[];
    periodo: Periodo;
    now: Date;
    emitidoPor: string;
    esDemo: boolean;
  },
): Promise<InformeData> {
  const { campoId, periodo, secciones } = opts;
  const row = await getCampoRow(db, campoId);
  if (!row) throw new AppError('not_found', 404, 'Campo no encontrado');
  const sm = await getCampaignStartMonth(db, campoId);

  // Solo se copian datos que no revelan la ubicación exacta ni contactos.
  const data: InformeData = {
    emitidoAt: opts.now.toISOString(),
    emitidoPor: opts.emitidoPor,
    esDemo: opts.esDemo,
    periodo,
    secciones,
    campo: {
      nombre: row.name,
      localidad: row.localidad,
      provincia: row.area1Name ?? null,
      partido: row.area2Name ?? null,
      pais: row.countryCode,
      superficieHa: row.superficieHa,
      responsable: row.responsableNombre ?? null,
    },
  };

  const lotesRows = secciones.some((s) => s !== 'lluvias') ? await listLotes(db, campoId) : [];
  const nombreLote = new Map(lotesRows.map((l) => [l.id, l.name]));

  if (secciones.includes('lluvias')) {
    const [rows, pluvios] = await Promise.all([
      listLluvias(db, campoId, { desde: periodo.desde, hasta: periodo.hasta }),
      listPluviometros(db, campoId),
    ]);
    const nombrePluvio = new Map(pluvios.map((p) => [p.id, p.name]));
    const nombre = (id: string | null) => (id ? (nombrePluvio.get(id) ?? 'Pluviómetro') : 'Campo');
    const meses = mesesEntre(periodo.desde, periodo.hasta);
    const porSerie = new Map<string, SerieLluvia>();
    for (const r of rows) {
      const key = nombre(r.pluviometroId);
      let s = porSerie.get(key);
      if (!s) {
        s = {
          pluviometro: key,
          totalMm: 0,
          dias: 0,
          meses: meses.map((periodo) => ({ periodo, mm: 0, dias: 0 })),
        };
        porSerie.set(key, s);
      }
      s.totalMm += r.mm;
      if (r.mm > 0) s.dias += 1;
      const m = s.meses.find((x) => x.periodo === r.fecha.slice(0, 7));
      if (m) {
        m.mm += r.mm;
        if (r.mm > 0) m.dias += 1;
      }
    }
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const series = [...porSerie.values()].map((s) => ({
      ...s,
      totalMm: r1(s.totalMm),
      meses: s.meses.map((m) => ({ ...m, mm: r1(m.mm) })),
    }));
    data.lluvias = {
      series,
      filas: rows.slice(0, MAX_FILAS).map((r) => ({
        fecha: r.fecha,
        pluviometro: nombre(r.pluviometroId),
        mm: r.mm,
        nota: r.nota,
      })),
      truncado: rows.length > MAX_FILAS,
    };
  }

  if (secciones.includes('cultivos')) {
    const campanas = campanasDelPeriodo(periodo, sm);
    const ids = lotesRows.map((l) => l.id);
    const cult = ids.length
      ? await db
          .select()
          .from(cultivosCampana)
          .where(
            and(inArray(cultivosCampana.loteId, ids), inArray(cultivosCampana.campana, campanas)),
          )
          .orderBy(
            asc(cultivosCampana.campana),
            asc(cultivosCampana.fechaSiembra),
            asc(cultivosCampana.cultivo),
          )
      : [];
    data.cultivos = {
      filas: cult.map((c) => ({
        campana: c.campana,
        lote: nombreLote.get(c.loteId) ?? '',
        cultivo: c.cultivo,
        siembra: c.fechaSiembra,
        cosecha: c.fechaCosecha,
        rindeKgHa: c.rindeKgHa,
      })),
      lotes: lotesRows.map((l) => ({
        lote: l.name,
        superficieHa: l.superficieHa,
        tipoSuelo: l.tipoSuelo,
        serieSuelo: l.serieSuelo,
        aptitud: l.aptitud,
      })),
    };
  }

  if (secciones.includes('suelo')) {
    const rows = await db
      .select()
      .from(analisisSuelo)
      .where(
        and(
          eq(analisisSuelo.campoId, campoId),
          gte(analisisSuelo.fecha, periodo.desde),
          lte(analisisSuelo.fecha, periodo.hasta),
        ),
      )
      .orderBy(desc(analisisSuelo.fecha), desc(analisisSuelo.createdAt))
      .limit(MAX_FILAS);
    data.suelo = {
      filas: rows.map((a) => ({
        fecha: a.fecha,
        lote: nombreLote.get(a.loteId) ?? '',
        profundidad:
          a.profundidadDesdeCm !== null && a.profundidadHastaCm !== null
            ? `${a.profundidadDesdeCm}-${a.profundidadHastaCm} cm`
            : null,
        laboratorio: a.laboratorio,
        ph: a.ph,
        moPct: a.moPct,
        pPpm: a.pPpm,
        nNitratosPpm: a.nNitratosPpm,
        otros:
          Object.entries(a.otros ?? {})
            .map(([k, v]) => `${k}: ${v.valor} ${v.unidad}`)
            .join('; ') || null,
      })),
    };
  }

  if (secciones.includes('novedades')) {
    const rows = await db
      .select({
        fecha: novedades.fecha,
        loteId: novedades.loteId,
        texto: novedades.texto,
        autor: users.nombre,
      })
      .from(novedades)
      .innerJoin(users, eq(users.id, novedades.authorId))
      .where(
        and(
          eq(novedades.campoId, campoId),
          gte(novedades.fecha, periodo.desde),
          lte(novedades.fecha, periodo.hasta),
        ),
      )
      .orderBy(desc(novedades.fecha), desc(novedades.id))
      .limit(MAX_FILAS + 1);
    data.novedades = {
      filas: rows.slice(0, MAX_FILAS).map((n) => ({
        fecha: n.fecha,
        lote: n.loteId ? (nombreLote.get(n.loteId) ?? null) : null,
        autor: n.autor,
        texto: n.texto,
      })),
      truncado: rows.length > MAX_FILAS,
    };
  }

  return data;
}
