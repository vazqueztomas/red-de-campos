import type { AnalisisOut } from '@campos/shared/suelo';
import { fetchClimaResumen, hoyAr, restarDias } from '@/features/clima/api';
import { api } from '@/lib/api';
import type { CampoResumen, MiCampo } from './types';

/** Cuántos campos se resumen con datos (el resto aparece en la lista simple). */
export const MAX_RESUMENES = 6;
const VENTANA_LLUVIAS_DIAS = 120;

const ok = <T>(r: PromiseSettledResult<T>): T | null => (r.status === 'fulfilled' ? r.value : null);

/** Días corridos entre dos `YYYY-MM-DD` (hasta - desde). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round(
    (new Date(`${hasta}T00:00:00Z`).getTime() - new Date(`${desde}T00:00:00Z`).getTime()) /
      86_400_000,
  );
}

export interface LluviaFila {
  fecha: string;
  mm: number;
  pluviometroId?: string | null;
}

/**
 * Lluvia del mes (`YYYY-MM`). Los pluviómetros miden lo mismo en lugares distintos, así que no se
 * suman entre sí: se toma el total del pluviómetro (o de las cargas sin pluviómetro) que más acumuló.
 */
export function mmDelMes(lluvias: LluviaFila[], mes: string): number {
  const porSerie = new Map<string | null, number>();
  for (const x of lluvias) {
    if (!x.fecha.startsWith(mes)) continue;
    const k = x.pluviometroId ?? null;
    porSerie.set(k, (porSerie.get(k) ?? 0) + x.mm);
  }
  const max = Math.max(0, ...porSerie.values());
  return Math.round(max * 10) / 10;
}

/**
 * Junta lo que se muestra de un campo con los endpoints que ya existen (sin API nueva). Cada
 * consulta puede fallar sola: lo que no llega queda en `null` y la tarjeta simplemente no lo muestra.
 */
export async function cargarResumenCampo(campo: MiCampo, now: Date): Promise<CampoResumen> {
  const hoy = hoyAr(now);
  const esResponsable = campo.role === 'responsable';
  const [lluvias, clima, analisis, solicitudes, miembros, links] = await Promise.allSettled([
    api<{ lluvias: LluviaFila[] }>(`/campos/${campo.id}/lluvias`, {
      query: { desde: restarDias(hoy, VENTANA_LLUVIAS_DIAS) },
    }),
    fetchClimaResumen(campo.id),
    api<{ analisis: Pick<AnalisisOut, 'fecha'>[] }>(`/campos/${campo.id}/analisis-suelo`),
    esResponsable
      ? api<{ items: unknown[] }>(`/campos/${campo.id}/access-requests`, {
          query: { status: 'pending' },
        })
      : Promise.reject(new Error('n/a')),
    esResponsable
      ? api<{ members: unknown[] }>(`/campos/${campo.id}/members`)
      : Promise.reject(new Error('n/a')),
    esResponsable
      ? api<{ links: unknown[] }>(`/campos/${campo.id}/invite-links`)
      : Promise.reject(new Error('n/a')),
  ]);

  const l = ok(lluvias);
  const c = ok(clima);
  const s = ok(analisis);
  const m = ok(miembros);
  const k = ok(links);
  const sol = ok(solicitudes);

  const ultima = l?.lluvias?.[0];
  const mes = hoy.slice(0, 7);
  return {
    ultimaLluvia: l ? (ultima ? { fecha: ultima.fecha, mm: ultima.mm } : undefined) : null,
    mesMm: l ? mmDelMes(l.lluvias ?? [], mes) : null,
    variosPluviometros: l
      ? new Set((l.lluvias ?? []).map((x) => x.pluviometroId ?? null)).size > 1
      : false,
    diasDesdeLluviaFuerte: c?.diasDesdeLluviaFuerte ?? null,
    ultimoAnalisis: s
      ? ((s.analisis ?? [])
          .map((x) => x.fecha)
          .sort()
          .at(-1) ?? undefined)
      : null,
    solicitudesPendientes: sol ? (sol.items?.length ?? 0) : null,
    invito: m && k ? (m.members?.length ?? 0) > 1 || (k.links?.length ?? 0) > 0 : null,
  };
}
