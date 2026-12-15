import type { Labor, LaborTipo } from '@campos/shared/labores';

/** Un color por tipo de labor (las clases se escriben completas para que Tailwind las vea). */
export const TIPO_COLOR: Record<LaborTipo, { punto: string; chip: string }> = {
  siembra: { punto: 'bg-emerald-600', chip: 'border-emerald-600 text-emerald-800' },
  aplicacion: { punto: 'bg-sky-600', chip: 'border-sky-600 text-sky-800' },
  fertilizacion: { punto: 'bg-amber-600', chip: 'border-amber-600 text-amber-800' },
  labranza: { punto: 'bg-stone-600', chip: 'border-stone-600 text-stone-800' },
  cosecha: { punto: 'bg-orange-600', chip: 'border-orange-600 text-orange-800' },
  otro: { punto: 'bg-neutral-500', chip: 'border-neutral-500 text-neutral-700' },
};

export const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Mes `m` (1-12) en semanas de lunes a domingo; `null` rellena los días de otros meses. */
export function semanasDelMes(y: number, m: number): (string | null)[][] {
  const dias = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const celdas: (string | null)[] = [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: dias }, (_, i) => ymd(y, m, i + 1)),
  ];
  while (celdas.length % 7) celdas.push(null);
  return Array.from({ length: celdas.length / 7 }, (_, i) => celdas.slice(i * 7, i * 7 + 7));
}

/** Labores por día; una labor con `fechaFin` aparece en todos los días del rango (hasta 60). */
export function laboresPorDia(labores: Labor[]): Map<string, Labor[]> {
  const out = new Map<string, Labor[]>();
  for (const l of labores) {
    const fin = l.fechaFin && l.fechaFin > l.fecha ? l.fechaFin : l.fecha;
    const d = new Date(`${l.fecha}T00:00:00Z`);
    for (let i = 0; i < 60; i++) {
      const k = d.toISOString().slice(0, 10);
      if (k > fin) break;
      out.set(k, [...(out.get(k) ?? []), l]);
      d.setUTCDate(d.getUTCDate() + 1);
    }
  }
  return out;
}

export function hoyLocal(now = new Date()): string {
  return ymd(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function mesDeFecha(fecha: string): { y: number; m: number } {
  return { y: Number(fecha.slice(0, 4)), m: Number(fecha.slice(5, 7)) };
}

export function mesSiguiente({ y, m }: { y: number; m: number }, n: number) {
  const idx = y * 12 + (m - 1) + n;
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 };
}
