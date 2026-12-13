'use client';

import type { StatsPeriodo } from '@campos/shared/superadmin';
import { useState } from 'react';

/** Etiqueta corta de un bucket ('2026-12-09') según el período. */
export function bucketLabel(bucket: string, periodo: StatsPeriodo, largo = false): string {
  const [y, m, d] = bucket.split('-').map(Number);
  const date = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1));
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-AR', { ...o, timeZone: 'UTC' }).format(date).replace('.', '');
  if (periodo === 'mes') return fmt({ month: 'short', year: largo ? 'numeric' : '2-digit' });
  const s = fmt({ day: 'numeric', month: 'short', ...(largo ? { year: 'numeric' } : {}) });
  return periodo === 'semana' ? `sem. ${s}` : s;
}

const W = 360;
const H = 170;
const PAD = { top: 10, right: 4, bottom: 22, left: 28 };
// Un solo tono (identidad de la marca) para todas las series: cada gráfico es una sola métrica.
const BAR = 'var(--color-cultivo)';
const BAR_ACTIVE = 'var(--color-cultivo-oscuro)';

function niceTop(max: number) {
  if (max <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((s) => s * 4 >= max) ?? pow * 10;
  return step * 4;
}

/**
 * Barras de una sola métrica en el tiempo. SVG propio que escala al ancho (celular y escritorio);
 * tocar o pasar por una barra muestra su valor arriba del gráfico.
 */
export function BarSeries({
  title,
  values,
  buckets,
  periodo,
  total,
  unit,
  testId,
}: {
  title: string;
  values: number[];
  buckets: string[];
  periodo: StatsPeriodo;
  /** Texto del total (p. ej. "34 en el período"). */
  total: string;
  /** Sustantivo de la unidad para el detalle ("registros"). */
  unit: string;
  testId?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const n = Math.max(values.length, 1);
  const top = niceTop(Math.max(0, ...values));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / n;
  const gap = Math.min(2, slot * 0.25);
  const barW = Math.max(1, slot - gap);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const ticks = [0, top / 2, top];
  const labelIdx = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];
  const detail =
    active !== null
      ? `${bucketLabel(buckets[active] ?? '', periodo, true)}: ${values[active]} ${unit}`
      : total;
  const resumen = `${title}. ${total}.`;

  return (
    <figure className="flex flex-col gap-1" data-testid={testId}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-tinta-2" aria-live="polite">
          {detail}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={resumen}
        className="h-auto w-full touch-manipulation"
        onMouseLeave={() => setActive(null)}
      >
        {ticks.map((tk) => (
          <g key={tk}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(tk)}
              y2={y(tk)}
              stroke="var(--color-linea)"
              strokeWidth={1}
            />
            <text x={PAD.left - 4} y={y(tk) + 4} textAnchor="end" fontSize="11" fill="#4f5b50">
              {Number.isInteger(tk) ? tk : tk.toFixed(1)}
            </text>
          </g>
        ))}
        {values.map((v, i) => {
          const x = PAD.left + i * slot + gap / 2;
          const h = Math.max(0, (v / top) * innerH);
          const r = Math.min(4, barW / 2, h);
          const yTop = PAD.top + innerH - h;
          // Barra con esquinas superiores redondeadas, apoyada en la base.
          const d =
            h > 0
              ? `M${x},${PAD.top + innerH} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${PAD.top + innerH} Z`
              : '';
          return (
            <g key={buckets[i] ?? i}>
              {d && <path d={d} fill={active === i ? BAR_ACTIVE : BAR} />}
              {/* Zona de toque más grande que la barra (alto completo). */}
              {/* biome-ignore lint/a11y/noStaticElementInteractions: el valor también está en la tabla */}
              <rect
                x={PAD.left + i * slot}
                y={PAD.top}
                width={slot}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setActive(i)}
                onClick={() => setActive(i)}
              />
            </g>
          );
        })}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + innerH}
          y2={PAD.top + innerH}
          stroke="#4f5b50"
          strokeWidth={1}
        />
        {labelIdx.map((i, k) => (
          <text
            key={i}
            x={PAD.left + i * slot + slot / 2}
            y={H - 6}
            textAnchor={
              k === 0 && n > 1 ? 'start' : k === labelIdx.length - 1 && n > 1 ? 'end' : 'middle'
            }
            fontSize="11"
            fill="#4f5b50"
          >
            {bucketLabel(buckets[i] ?? '', periodo)}
          </text>
        ))}
      </svg>
    </figure>
  );
}

/** Embudo: barras horizontales con el % de cada paso sobre el anterior. */
export function Funnel({
  steps,
  pctLabel,
}: {
  steps: Array<{ label: string; value: number }>;
  pctLabel: (pct: number) => string;
}) {
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <ol className="flex flex-col gap-3" data-testid="superadmin-funnel">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1]!.value : null;
        // Si un paso supera al anterior (p. ej. registros sin visitas medidas) el % no tiene sentido.
        const pct = prev && s.value <= prev ? Math.round((s.value / prev) * 100) : null;
        return (
          <li key={s.label} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
              <span className="font-semibold">{s.label}</span>
              <span>
                <strong className="tabular-nums">{s.value}</strong>
                {pct !== null && <span className="text-tinta-2"> · {pctLabel(pct)}</span>}
              </span>
            </div>
            <div className="h-3 w-full rounded bg-cultivo-suave">
              <div
                className="h-3 rounded bg-cultivo"
                style={{ width: `${Math.max(s.value > 0 ? 2 : 0, (s.value / max) * 100)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function StatTile({ label, value, tone }: { label: string; value: number; tone?: 'aviso' }) {
  return (
    <div
      className={`flex flex-col rounded border-[1.5px] p-3 ${
        tone === 'aviso' && value > 0 ? 'border-aviso-borde bg-aviso' : 'border-linea bg-superficie'
      }`}
    >
      <span className="font-display text-2xl font-extrabold tabular-nums">{value}</span>
      <span className="text-sm text-tinta-2">{label}</span>
    </div>
  );
}
