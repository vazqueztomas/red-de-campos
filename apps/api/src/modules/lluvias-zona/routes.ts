import { campanaDe } from '@campos/shared/campana';
import {
  celdaZona,
  type LluviasZonasDto,
  LluviasZonasQuery,
  MIN_CAMPOS_ZONA,
  mediana,
  type ZonaCeldaDto,
} from '@campos/shared/lluvias-zona';
import { and, between, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import {
  campos,
  countries,
  estacionesLluvia,
  estacionesLluviaDiario,
  lluvias,
} from '../../db/schema';
import { requireUser } from '../auth/session';
import { selectCampos } from '../campos/queries';
import { addDays, hoyAr } from '../clima/series';
import { sameSandboxSql } from '../demo/scope';
import { type EstacionSerie, estacionesValidas } from '../lluvia-estimada/estimar';
import { INTA_FUENTE } from '../lluvia-estimada/inta';
import { parseCampana } from '../lluvias/acumulados';

// Cada estación estima una celda de ~25 km a su alrededor.
const ZONA_LAT = 0.25;
const ZONA_LNG = 0.3;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const r1 = (v: number) => Math.round(v * 10) / 10;

const routes: FastifyPluginAsync = async (app) => {
  /**
   * GET /v1/lluvias/zonas?periodo=7d|30d|campana
   * Lluvia acumulada por celda de ~25 km, con la mediana de los campos que la comparten. Solo
   * entran campos cuyo responsable eligió mostrar lluvias (`datos_publicos` lluvias o basicos),
   * ubicados por su zona pública, y una celda con menos de MIN_CAMPOS_ZONA campos no se muestra.
   * Debajo van celdas estimadas con las estaciones de INTA, marcadas como tales.
   */
  app.get('/lluvias/zonas', async (req): Promise<LluviasZonasDto> => {
    const user = requireUser(req);
    const { periodo } = LluviasZonasQuery.parse(req.query);
    const now = app.clock.now();
    const hasta = hoyAr(now);

    const rows = await selectCampos(app.db).where(
      and(
        isNull(campos.deletedAt),
        sql`${campos.hidden} = false`,
        inArray(campos.datosPublicos, ['lluvias', 'basicos']),
        sameSandboxSql(user),
      ),
    );
    const paises = await app.db
      .select({ code: countries.code, m: countries.campaignStartMonth })
      .from(countries);
    const inicioPais = new Map(paises.map((p) => [p.code, p.m]));
    const desdeDe = (countryCode: string): string => {
      if (periodo === '7d') return addDays(hasta, -6);
      if (periodo === '30d') return addDays(hasta, -29);
      const m = inicioPais.get(countryCode) ?? 1;
      const y = parseCampana(campanaDe(now, m), m);
      return `${y}-${String(m).padStart(2, '0')}-01`;
    };
    const desdeMin = rows.reduce((min, r) => {
      const d = desdeDe(r.countryCode);
      return d < min ? d : min;
    }, hasta);

    // Por campo y día se promedian los pluviómetros; el campo suma sus días.
    const porDia =
      rows.length === 0
        ? []
        : await app.db
            .select({
              campoId: lluvias.campoId,
              fecha: lluvias.fecha,
              mm: sql<number>`avg(${lluvias.mm})::float8`,
            })
            .from(lluvias)
            .where(
              and(
                inArray(
                  lluvias.campoId,
                  rows.map((r) => r.id),
                ),
                gte(lluvias.fecha, desdeMin),
                lte(lluvias.fecha, hasta),
              ),
            )
            .groupBy(lluvias.campoId, lluvias.fecha);
    const porCampo = new Map<string, number>();
    const desdeCampo = new Map(rows.map((r) => [r.id, desdeDe(r.countryCode)]));
    for (const d of porDia) {
      if (d.fecha < desdeCampo.get(d.campoId)!) continue;
      porCampo.set(d.campoId, (porCampo.get(d.campoId) ?? 0) + d.mm);
    }

    // Solo cuentan los campos con alguna lluvia cargada en el período (no cargar ≠ 0 mm).
    const celdas = new Map<string, { bbox: ZonaCeldaDto['bbox']; mms: number[] }>();
    for (const r of rows) {
      const mm = porCampo.get(r.id);
      if (mm === undefined) continue;
      const [lng, lat] = r.locationPublic.coordinates as [number, number];
      const c = celdaZona(lat, lng);
      const e = celdas.get(c.key) ?? { bbox: [...c.bbox] as ZonaCeldaDto['bbox'], mms: [] };
      e.mms.push(mm);
      celdas.set(c.key, e);
    }
    const out: ZonaCeldaDto[] = [];

    // Estimación de fondo con estaciones de INTA (las confiables, sumadas en el mismo período).
    const estaciones = await app.db
      .select({
        id: estacionesLluvia.id,
        lat: estacionesLluvia.lat,
        lng: estacionesLluvia.lng,
        fecha: estacionesLluviaDiario.fecha,
        mm: estacionesLluviaDiario.mm,
      })
      .from(estacionesLluvia)
      .innerJoin(estacionesLluviaDiario, eq(estacionesLluviaDiario.estacionId, estacionesLluvia.id))
      .where(between(estacionesLluviaDiario.fecha, addDays(desdeMin, -29), hasta));
    const series = new Map<string, EstacionSerie>();
    for (const e of estaciones) {
      const s = series.get(e.id) ?? { id: e.id, lat: e.lat, lng: e.lng, mm: new Map() };
      s.mm.set(e.fecha, e.mm);
      series.set(e.id, s);
    }
    const todas = [...series.values()];
    // Solo cuentan las estaciones que funcionan hoy (o el último día con dato).
    const ultimo = todas.reduce(
      (m, e) => [...e.mm.keys()].reduce((x, f) => (f > x ? f : x), m),
      '',
    );
    const validas = new Set(estacionesValidas(todas, ultimo).map((e) => e.id));
    let hayEstimada = false;
    for (const e of todas) {
      if (!validas.has(e.id)) continue;
      let mm = 0;
      for (const [f, v] of e.mm) if (f >= desdeMin && f <= hasta) mm += v;
      hayEstimada = true;
      out.push({
        bbox: [
          r4(e.lng - ZONA_LNG / 2),
          r4(e.lat - ZONA_LAT / 2),
          r4(e.lng + ZONA_LNG / 2),
          r4(e.lat + ZONA_LAT / 2),
        ],
        mm: r1(mm),
        campos: null,
        fuente: 'estimada',
      });
    }
    for (const e of celdas.values()) {
      if (e.mms.length < MIN_CAMPOS_ZONA) continue;
      out.push({ bbox: e.bbox, mm: r1(mediana(e.mms)), campos: e.mms.length, fuente: 'campos' });
    }

    return {
      periodo,
      desde: desdeMin,
      hasta,
      minCampos: MIN_CAMPOS_ZONA,
      celdas: out,
      fuenteEstimada: hayEstimada ? INTA_FUENTE : null,
    };
  });
};

export default routes;
