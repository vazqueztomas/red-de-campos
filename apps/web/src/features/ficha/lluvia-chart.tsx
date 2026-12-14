'use client';

import type { FichaAcumulados } from '@campos/shared/ficha';
import { useTranslations } from 'next-intl';

export const SERIES_COLORS = ['#15803d', '#1d4ed8', '#b45309', '#7e22ce', '#be123c', '#0f766e'];

export function mesCorto(periodo: string): string {
  const [y, m] = periodo.split('-').map(Number);
  if (!y || !m) return periodo;
  return new Intl.DateTimeFormat('es-AR', { month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, 1)))
    .replace('.', '');
}

export function nombreSerie(
  s: FichaAcumulados,
  idx: number,
  t: (k: string, v?: Record<string, string | number>) => string,
  nombres: Record<string, string> = {},
): string {
  if (s.pluviometroId === null) return t('serieCampo');
  return nombres[s.pluviometroId] ?? t('seriePluviometro', { n: idx + 1 });
}

const W = 640;
const H = 260;
const PAD = { top: 12, right: 8, bottom: 28, left: 40 };

/** Barras agrupadas por mes (12) con una serie por pluviómetro. SVG propio y accesible. */
export function LluviaChart({
  series,
  campana,
  nombresPluviometros,
  sinNombre = false,
}: {
  series: FichaAcumulados[];
  campana: string;
  nombresPluviometros?: Record<string, string>;
  /** Ficha pública: un solo total del campo, sin etiqueta de pluviómetro. */
  sinNombre?: boolean;
}) {
  const t = useTranslations('campo.completa.lluvias');
  const meses = series[0]?.meses ?? [];
  const max = Math.max(10, ...series.flatMap((s) => s.meses.map((m) => m.mmTotal)));
  const top = Math.ceil(max / 50) * 50;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const groupW = innerW / Math.max(meses.length, 1);
  const barW = Math.max(2, (groupW * 0.8) / Math.max(series.length, 1));
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;

  const nombres = series.map((s, i) =>
    sinNombre ? '' : nombreSerie(s, i, t, nombresPluviometros),
  );
  const resumen = series
    .map((s, i) =>
      sinNombre
        ? `${Math.round(s.total.mmTotal)} mm`
        : t('totalSerie', { serie: nombres[i] ?? '', mm: Math.round(s.total.mmTotal) }),
    )
    .join('; ');
  const alt = t('alt', { campana, resumen: resumen || t('sinDatos') });
  const ticks = [0, 0.5, 1].map((f) => Math.round(top * f));

  return (
    <figure className="space-y-2" data-testid="lluvia-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={alt} className="h-auto w-full">
        <title>{alt}</title>
        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tk)} y2={y(tk)} stroke="#d4d4d4" />
            <text x={PAD.left - 4} y={y(tk) + 4} textAnchor="end" fontSize="11" fill="#525252">
              {tk}
            </text>
          </g>
        ))}
        {meses.map((m, mi) => (
          <text
            key={m.periodo}
            x={PAD.left + mi * groupW + groupW / 2}
            y={H - 8}
            textAnchor="middle"
            fontSize="11"
            fill="#525252"
          >
            {mesCorto(m.periodo)}
          </text>
        ))}
        {series.map((s, si) =>
          s.meses.map((m, mi) => {
            const x = PAD.left + mi * groupW + (groupW - barW * series.length) / 2 + si * barW;
            const h = (m.mmTotal / top) * innerH;
            return (
              <rect
                key={`${s.pluviometroId ?? 'campo'}-${m.periodo}`}
                data-testid="lluvia-barra"
                x={x}
                y={y(m.mmTotal)}
                width={barW - 1}
                height={h}
                fill={SERIES_COLORS[si % SERIES_COLORS.length]}
              >
                <title>{`${nombres[si] ? `${nombres[si]} · ` : ''}${mesCorto(m.periodo)}: ${m.mmTotal} mm`}</title>
              </rect>
            );
          }),
        )}
      </svg>
      <figcaption className="flex flex-wrap gap-3 text-xs">
        {series.map((s, i) => (
          <span key={s.pluviometroId ?? 'campo'} className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3"
              style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }}
            />
            {nombres[i] ? `${nombres[i]}: ` : ''}
            {Math.round(s.total.mmTotal)} mm · {t('dias', { n: s.total.diasConLluvia })}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
