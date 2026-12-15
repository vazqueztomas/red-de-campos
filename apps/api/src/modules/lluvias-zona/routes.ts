import { campanaDe } from '@campos/shared/campana';
import {
  celdaZona,
  type LluviasZonasDto,
  LluviasZonasQuery,
  MIN_CAMPOS_ZONA,
  mediana,
  type ZonaCeldaDto,
} from '@campos/shared/lluvias-zona';
import { and, between, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { campos, climaCeldas, climaDiario, countries, lluvias } from '../../db/schema';
import { requireUser } from '../auth/session';
import { selectCampos } from '../campos/queries';
import { NASA_POWER_FUENTE } from '../clima/provider';
import { addDays, hoyAr } from '../clima/series';
import { sameSandboxSql } from '../demo/scope';
import { parseCampana } from '../lluvias/acumulados';

// Celda de NASA POWER (0,5° × 0,625°), centrada en `clima_celdas.lat/lng`.
const NASA_LAT = 0.5;
const NASA_LNG = 0.625;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const r1 = (v: number) => Math.round(v * 10) / 10;

const routes: FastifyPluginAsync = async (app) => {
  /**
   * GET /v1/lluvias/zonas?periodo=7d|30d|campana
   * Lluvia acumulada por celda de ~25 km, con la mediana de los campos que la comparten. Solo
   * entran campos cuyo responsable eligió mostrar lluvias (`datos_publicos` lluvias o basicos),
   * ubicados por su zona pública, y una celda con menos de MIN_CAMPOS_ZONA campos no se muestra.
   * Debajo van celdas estimadas por satélite (NASA POWER), marcadas como tales.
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

    // Estimación satelital de fondo (NASA POWER): suma de la celda en el mismo período.
    const nasa = await app.db
      .select({
        lat: climaCeldas.lat,
        lng: climaCeldas.lng,
        mm: sql<number>`sum(${climaDiario.lluviaMm})::float8`,
      })
      .from(climaCeldas)
      .innerJoin(climaDiario, sql`${climaDiario.celdaId} = ${climaCeldas.id}`)
      .where(
        and(sql`${climaCeldas.fuente} = 'nasa_power'`, between(climaDiario.fecha, desdeMin, hasta)),
      )
      .groupBy(climaCeldas.id, climaCeldas.lat, climaCeldas.lng);
    for (const n of nasa) {
      if (n.mm == null) continue;
      out.push({
        bbox: [
          r4(n.lng - NASA_LNG / 2),
          r4(n.lat - NASA_LAT / 2),
          r4(n.lng + NASA_LNG / 2),
          r4(n.lat + NASA_LAT / 2),
        ],
        mm: r1(n.mm),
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
      fuenteEstimada: nasa.length ? NASA_POWER_FUENTE : null,
    };
  });
};

export default routes;
