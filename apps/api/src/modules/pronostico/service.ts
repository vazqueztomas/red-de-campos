import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { pronosticoCache } from '../../db/schema';
import { addDays, hoyAr } from '../clima/series';
import type { HoraPronostico } from '../pulverizar/semaforo';
import type { ForecastProvider, Pt, TramoLluvia } from '../recorrido/providers';

/** MET pide no consultar de más: el pronóstico se reutiliza por 3 horas. */
export const PRONOSTICO_TTL_MS = 3 * 3_600_000;

export const celdaKey = (fp: ForecastProvider, c: Pt) => `${fp.id}:${c.lat},${c.lng}`;

/**
 * Tramos de lluvia prevista de una celda, con caché de 3 h en `pronostico_cache`. Si el
 * proveedor falla devuelve lo último guardado (aunque esté vencido) o null.
 */
export async function tramosDeCelda(
  app: FastifyInstance,
  fp: ForecastProvider,
  celda: Pt,
  now: Date,
): Promise<TramoLluvia[] | null> {
  const key = celdaKey(fp, celda);
  const [cached] = await app.db.select().from(pronosticoCache).where(eq(pronosticoCache.key, key));
  if (cached && now.getTime() - cached.fetchedAt.getTime() < PRONOSTICO_TTL_MS)
    return cached.data as TramoLluvia[];
  try {
    const fresh = await fp.fetch(celda);
    await app.db
      .insert(pronosticoCache)
      .values({ key, data: fresh, fetchedAt: now })
      .onConflictDoUpdate({ target: pronosticoCache.key, set: { data: fresh, fetchedAt: now } });
    return fresh;
  } catch (err) {
    app.log.warn({ err }, 'pronostico: falló el proveedor');
    return (cached?.data as TramoLluvia[] | undefined) ?? null;
  }
}

/** Horas del pronóstico (semáforo de pulverizar), con el mismo caché de 3 h y la misma tolerancia a fallas. */
export async function horasDeCelda(
  app: FastifyInstance,
  fp: ForecastProvider,
  celda: Pt,
  now: Date,
): Promise<HoraPronostico[] | null> {
  if (!fp.fetchHoras) return null;
  const key = `${fp.id}:horas:${celda.lat},${celda.lng}`;
  const [cached] = await app.db.select().from(pronosticoCache).where(eq(pronosticoCache.key, key));
  if (cached && now.getTime() - cached.fetchedAt.getTime() < PRONOSTICO_TTL_MS) {
    return cached.data as HoraPronostico[];
  }
  try {
    const fresh = await fp.fetchHoras(celda);
    await app.db
      .insert(pronosticoCache)
      .values({ key, data: fresh, fetchedAt: now })
      .onConflictDoUpdate({ target: pronosticoCache.key, set: { data: fresh, fetchedAt: now } });
    return fresh;
  } catch (err) {
    app.log.warn({ err }, 'pronostico: falló el proveedor (horas)');
    return (cached?.data as HoraPronostico[] | undefined) ?? null;
  }
}

/**
 * Lluvia prevista por día (hoy y los 6 siguientes). Cada tramo de 6 h cuenta en el día en que
 * empieza (hora UTC del tramo = hora local del medio del tramo), y el tramo en curso cuenta
 * entero. Días sin ningún tramo quedan fuera.
 */
export function diasDePronostico(
  tramos: TramoLluvia[],
  now: Date,
  cantidad = 7,
): Array<{ fecha: string; mm: number }> {
  const hoy = hoyAr(now);
  const dias = Array.from({ length: cantidad }, (_, i) => addDays(hoy, i));
  const out = new Map<string, { mm: number; n: number }>(dias.map((d) => [d, { mm: 0, n: 0 }]));
  for (const t of tramos) {
    const ini = new Date(t.t).getTime();
    if (ini + 6 * 3_600_000 <= now.getTime()) continue;
    const d = out.get(new Date(t.t).toISOString().slice(0, 10));
    if (!d) continue;
    d.mm += t.mm;
    d.n += 1;
  }
  return dias
    .filter((f) => out.get(f)!.n > 0)
    .map((fecha) => ({ fecha, mm: Math.round(out.get(fecha)!.mm * 10) / 10 }));
}
