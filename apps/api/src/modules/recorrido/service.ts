import {
  INICIO_ID,
  minutosPara,
  type PronosticoCampoDto,
  type RecorridoDatosDto,
  type RecorridoDatosQuery,
  type RecorridoParDto,
  rutaKm,
} from '@campos/shared/recorrido';
import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { campos, pronosticoCache, rutaCache } from '../../db/schema';
import { authorize } from '../access/authorize';
import { createRateLimiter } from '../auth/rate-limit';
import { selectCampos } from '../campos/queries';
import {
  type ForecastProvider,
  lluviaPrevista,
  type Pt,
  type RecorridoProviders,
  type TramoLluvia,
} from './providers';

/** Una ruta por calles casi no cambia: se reutiliza por 180 días. */
const RUTA_TTL_MS = 180 * 86_400_000;
/** MET pide no consultar de más: el pronóstico se reutiliza por 3 horas. */
const PRONOSTICO_TTL_MS = 3 * 3_600_000;
/** Tope de cálculos reales de ruta por persona, para acotar el gasto de créditos de ArcGIS. */
const RUTAS_POR_HORA = 20;

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const keyOf = (a: Pt, b: Pt) => `${r4(a.lat)},${r4(a.lng)}>${r4(b.lat)},${r4(b.lng)}`;

interface Nodo extends Pt {
  id: string;
}

export async function getRecorridoDatos(
  app: FastifyInstance,
  providers: RecorridoProviders,
  userId: string,
  q: RecorridoDatosQuery,
): Promise<RecorridoDatosDto> {
  const now = app.clock.now();
  // Permisos: leer la ficha completa de cada campo (da la ubicación real).
  for (const id of q.ids) await authorize(app.db, userId, id, 'campo.read_full', now);

  const rows = await selectCampos(app.db).where(
    and(isNull(campos.deletedAt), inArray(campos.id, q.ids)),
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const stops = q.ids.flatMap((id): Array<Nodo & { pub: Pt }> => {
    const r = byId.get(id);
    if (!r) return [];
    const [lng, lat] = r.location.coordinates;
    const [plng, plat] = r.locationPublic.coordinates;
    return [{ id, lat, lng, pub: { lat: plat, lng: plng } }];
  });
  const nodos: Nodo[] = [
    ...(q.lat !== undefined && q.lng !== undefined
      ? [{ id: INICIO_ID, lat: q.lat, lng: q.lng }]
      : []),
    ...stops,
  ];

  // --- Rutas -----------------------------------------------------------------------------
  const pares: RecorridoParDto[] = [];
  const ordenados: Array<[Nodo, Nodo]> = [];
  for (const a of nodos) for (const b of nodos) if (a.id !== b.id) ordenados.push([a, b]);

  const cache = new Map<string, { km: number; minutos: number }>();
  if (ordenados.length) {
    const rowsCache = await app.db
      .select()
      .from(rutaCache)
      .where(
        and(
          inArray(
            rutaCache.key,
            ordenados.map(([a, b]) => keyOf(a, b)),
          ),
          gt(rutaCache.createdAt, new Date(now.getTime() - RUTA_TTL_MS)),
        ),
      );
    for (const r of rowsCache) cache.set(r.key, { km: r.km, minutos: r.minutos });
  }

  let nuevas: Map<string, { km: number; minutos: number }> | null = null;
  const faltan = ordenados.some(([a, b]) => !cache.has(keyOf(a, b)));
  if (faltan && providers.routing) {
    await createRateLimiter(app, {
      name: 'recorrido-rutas',
      max: RUTAS_POR_HORA,
      windowMs: 3_600_000,
      message: 'Armaste muchos recorridos seguidos, probá de nuevo en un rato',
    }).hit(userId);
    try {
      const m = await providers.routing.matrix(nodos);
      nuevas = new Map();
      const filas = new Map<string, { key: string; km: number; minutos: number; fuente: string }>();
      for (let i = 0; i < nodos.length; i++) {
        for (let j = 0; j < nodos.length; j++) {
          const c = m[i]?.[j];
          if (i === j || !c) continue;
          const key = keyOf(nodos[i]!, nodos[j]!);
          nuevas.set(key, c);
          filas.set(key, { key, km: c.km, minutos: c.minutos, fuente: providers.routing.id });
        }
      }
      if (filas.size) {
        await app.db
          .insert(rutaCache)
          .values([...filas.values()])
          .onConflictDoUpdate({
            target: rutaCache.key,
            set: {
              km: sql`excluded.km`,
              minutos: sql`excluded.minutos`,
              fuente: sql`excluded.fuente`,
              createdAt: now,
            },
          });
      }
    } catch (err) {
      // Sin créditos, clave inválida o caída del servicio: se sigue con estimaciones.
      app.log.warn({ err }, 'recorrido: falló el ruteo, se usan distancias estimadas');
    }
  }

  for (const [a, b] of ordenados) {
    const key = keyOf(a, b);
    const real = nuevas?.get(key) ?? cache.get(key);
    if (real) {
      pares.push({
        desde: a.id,
        hasta: b.id,
        km: real.km,
        minutos: real.minutos,
        fuente: 'arcgis',
      });
    } else {
      const km = rutaKm(a, b);
      pares.push({ desde: a.id, hasta: b.id, km, minutos: minutosPara(km), fuente: 'estimado' });
    }
  }

  // --- Pronóstico ------------------------------------------------------------------------
  const fp = providers.forecast;
  const pronostico = fp ? await pronosticoPorCampo(app, fp, stops, now) : [];

  return {
    pares,
    rutasProveedor: providers.routing?.nombre ?? null,
    pronosticoFuente: fp && pronostico.some((p) => p.mm3d !== null) ? fp.fuente : null,
    pronostico,
  };
}

/**
 * Lluvia prevista a 3 y 7 días por campo, sobre la ubicación PÚBLICA de cada uno. Una consulta por
 * celda de 0,1° y caché de 3 h en `pronostico_cache`. Si el proveedor falla, usa lo último
 * guardado o `null`. Lo usan el planificador de recorridos y el aviso diario de pronóstico.
 */
export async function pronosticoPorCampo(
  app: Pick<FastifyInstance, 'db' | 'log'>,
  fp: ForecastProvider,
  stops: Array<{ id: string; pub: Pt }>,
  now: Date,
): Promise<PronosticoCampoDto[]> {
  const pronostico: PronosticoCampoDto[] = [];
  {
    const celdas = new Map<string, Pt>();
    for (const s of stops) {
      const c = fp.celdaDe(s.pub);
      celdas.set(`${fp.id}:${c.lat},${c.lng}`, c);
    }
    const datos = new Map<string, TramoLluvia[] | null>();
    await Promise.all(
      [...celdas.entries()].map(async ([key, celda]) => {
        const [cached] = await app.db
          .select()
          .from(pronosticoCache)
          .where(eq(pronosticoCache.key, key));
        if (cached && now.getTime() - cached.fetchedAt.getTime() < PRONOSTICO_TTL_MS) {
          datos.set(key, cached.data);
          return;
        }
        try {
          const fresh = await fp.fetch(celda);
          await app.db
            .insert(pronosticoCache)
            .values({ key, data: fresh, fetchedAt: now })
            .onConflictDoUpdate({
              target: pronosticoCache.key,
              set: { data: fresh, fetchedAt: now },
            });
          datos.set(key, fresh);
        } catch (err) {
          app.log.warn({ err }, 'recorrido: falló el pronóstico');
          datos.set(key, cached?.data ?? null);
        }
      }),
    );
    for (const s of stops) {
      const c = fp.celdaDe(s.pub);
      const t = datos.get(`${fp.id}:${c.lat},${c.lng}`) ?? null;
      pronostico.push({
        campoId: s.id,
        mm3d: t ? lluviaPrevista(t, now, 72) : null,
        mm7d: t ? lluviaPrevista(t, now, 168) : null,
      });
    }
  }
  return pronostico;
}
