import type { Agrupacion, ClimaResponse, ClimaResumen } from '@campos/shared/clima';
import { api } from '@/lib/api';

export function fetchClima(
  campoId: string,
  q: { desde?: string; hasta?: string; agrupar: Agrupacion },
  signal?: AbortSignal,
) {
  return api<ClimaResponse>(`/campos/${campoId}/clima`, { query: q, signal });
}

export function fetchClimaResumen(campoId: string, fecha?: string, signal?: AbortSignal) {
  return api<ClimaResumen>(`/campos/${campoId}/clima/resumen`, { query: { fecha }, signal });
}

/** `YYYY-MM-DD` de hoy en Argentina (UTC−3). */
export function hoyAr(now = new Date()): string {
  return new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

export function restarDias(fecha: string, n: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export const fmtFecha = (f: string) =>
  new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${f.slice(0, 10)}T00:00:00Z`),
  );

/** Etiqueta corta del período según cómo se agrupa. */
export function etiquetaPeriodo(periodo: string, agrupar: Agrupacion): string {
  if (agrupar === 'campana') return periodo;
  if (agrupar === 'mes') {
    const [y, m] = periodo.split('-').map(Number);
    return new Intl.DateTimeFormat('es-AR', { month: 'short', year: '2-digit', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, 1)))
      .replace('.', '');
  }
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${periodo}T00:00:00Z`))
    .replace('.', '');
}
