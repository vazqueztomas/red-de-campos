'use client';

import type { CompararActividad } from '@campos/shared/comparar';
import { useTranslations } from 'next-intl';

const th = 'px-2 py-1 text-left font-medium';
const td = 'px-2 py-1 tabular-nums align-top';

export const total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

/** Texto "2 siembra · 1 aplicación" de las labores hechas por tipo. */
export function useLaboresTexto() {
  const t = useTranslations('comparar.actividad');
  return (hechas: Record<string, number>) => {
    const partes = Object.entries(hechas)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tipo, n]) => `${n} ${t(`tipo.${tipo}` as never)}`);
    return partes.length ? partes.join(' · ') : '—';
  };
}

/**
 * Qué se hizo y qué se cosechó: una columna por campaña (o por campo). `etiquetas[i]` es el
 * encabezado de `items[i]`.
 */
export function ActividadTabla({
  items,
  etiquetas,
  testId = 'comparar-actividad',
}: {
  items: CompararActividad[];
  etiquetas: string[];
  testId?: string;
}) {
  const t = useTranslations('comparar.actividad');
  const labores = useLaboresTexto();
  const num = (v: number | null, unidad = '') =>
    v == null ? '—' : `${v.toLocaleString('es-AR')}${unidad}`;
  const filas: Array<[string, (a: CompararActividad) => string]> = [
    ['haSembradas', (a) => num(a.haSembradas, ' ha')],
    ['lotesConCultivo', (a) => String(a.lotesConCultivo)],
    ['rinde', (a) => num(a.rindePromedioKgHa, ' kg/ha')],
    [
      'laboresHechas',
      (a) => {
        const n = total(a.laboresHechas);
        return n ? `${n} (${labores(a.laboresHechas)})` : '—';
      },
    ],
    ['laboresPlanificadas', (a) => String(a.laboresPlanificadas)],
    ['visitas', (a) => String(a.visitas)],
    ['novedades', (a) => String(a.novedades)],
    ['analisisSuelo', (a) => String(a.analisisSuelo)],
  ];
  const cultivos = [...new Set(items.flatMap((a) => a.porCultivo.map((c) => c.cultivo)))].sort();
  return (
    <div className="space-y-3" data-testid={testId}>
      <div className="overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={th} />
              {etiquetas.map((e) => (
                <th key={e} className={th}>
                  {e}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map(([k, f]) => (
              <tr key={k} className="border-t">
                <th scope="row" className={`${td} font-medium text-left`}>
                  {t(k as never)}
                </th>
                {items.map((a, i) => (
                  <td key={etiquetas[i]} className={td}>
                    {f(a)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cultivos.length > 0 && (
        <div className="overflow-auto">
          <table className="w-full text-sm" data-testid="comparar-por-cultivo">
            <caption className="pb-1 text-left text-xs text-tinta-2">{t('porCultivo')}</caption>
            <thead>
              <tr>
                <th className={th}>{t('cultivo')}</th>
                {etiquetas.map((e) => (
                  <th key={e} className={th}>
                    {e}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cultivos.map((c) => (
                <tr key={c} className="border-t">
                  <td className={`${td} font-medium`}>{c}</td>
                  {items.map((a, i) => {
                    const x = a.porCultivo.find((y) => y.cultivo === c);
                    return (
                      <td key={etiquetas[i]} className={td}>
                        {x
                          ? [
                              x.ha != null ? `${x.ha.toLocaleString('es-AR')} ha` : null,
                              x.rindeKgHa != null
                                ? `${x.rindeKgHa.toLocaleString('es-AR')} kg/ha`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || t('lotesN', { n: x.lotes })
                          : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Chips para elegir hasta `max` opciones (campañas, lotes o campos). */
export function Chips<T extends string>({
  opciones,
  elegidas,
  max,
  onToggle,
  legend,
  testId,
}: {
  opciones: Array<{ id: T; label: string }>;
  elegidas: T[];
  max: number;
  onToggle: (id: T) => void;
  legend: string;
  testId: string;
}) {
  const llena = max > 1 && elegidas.length >= max;
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs text-tinta-2">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((o) => {
          const on = elegidas.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              disabled={!on && llena}
              onClick={() => onToggle(o.id)}
              data-testid={testId}
              className={`min-h-12 rounded-full border-[1.5px] px-4 text-sm ${
                on
                  ? 'border-cultivo bg-cultivo text-white'
                  : 'border-linea-fuerte bg-superficie disabled:opacity-40'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Alterna una opción respetando mínimo 1 y máximo `max`. */
export function alternar<T>(prev: T[], id: T, max: number): T[] {
  if (prev.includes(id)) return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
  return prev.length < max ? [...prev, id] : prev;
}
