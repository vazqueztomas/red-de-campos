'use client';

import type { CompararCampana, CompararNormal } from '@campos/shared/comparar';
import { useTranslations } from 'next-intl';
import { mesCorto, SERIES_COLORS } from '@/features/ficha/lluvia-chart';

const W = 640;
const H = 260;
const PAD = { top: 12, right: 8, bottom: 28, left: 40 };
const innerW = W - PAD.left - PAD.right;
const innerH = H - PAD.top - PAD.bottom;

const color = (i: number) => SERIES_COLORS[i % SERIES_COLORS.length];

function Grid({ top, y }: { top: number; y: (v: number) => number }) {
  return (
    <>
      {[0, 0.5, 1].map((f) => {
        const tk = Math.round(top * f);
        return (
          <g key={f}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tk)} y2={y(tk)} stroke="#d4d4d4" />
            <text x={PAD.left - 4} y={y(tk) + 4} textAnchor="end" fontSize="11" fill="#525252">
              {tk}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function Leyenda({ campanas }: { campanas: CompararCampana[] }) {
  const t = useTranslations('comparar');
  return (
    <ul className="flex flex-wrap gap-3 text-xs">
      {campanas.map((c, i) => (
        <li key={c.campana} className="flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-3 w-3"
            style={{ background: color(i) }}
          />
          {c.campana}
          {c.parcial ? ` (${t('enCurso')})` : ''}
        </li>
      ))}
    </ul>
  );
}

/** Barras por mes (12) con una serie por campaña y, si hay, el promedio histórico como marca. */
export function MensualChart({
  campanas,
  normal,
}: {
  campanas: CompararCampana[];
  normal: CompararNormal | null;
}) {
  const t = useTranslations('comparar.lluvias');
  const meses = campanas[0]?.mensual ?? [];
  const max = Math.max(
    10,
    ...campanas.flatMap((c) => c.mensual.map((m) => m.mm ?? 0)),
    ...(normal?.mensual.map((m) => m ?? 0) ?? []),
  );
  const top = Math.ceil(max / 50) * 50;
  const groupW = innerW / Math.max(meses.length, 1);
  const barW = Math.max(2, (groupW * 0.8) / Math.max(campanas.length, 1));
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={t('mensualDescripcion')}
      className="h-auto w-full"
      data-testid="comparar-mensual"
    >
      <title>{t('mensualDescripcion')}</title>
      <Grid top={top} y={y} />
      {meses.map((m, mi) => (
        <text
          key={m.mes}
          x={PAD.left + mi * groupW + groupW / 2}
          y={H - 8}
          textAnchor="middle"
          fontSize="11"
          fill="#525252"
        >
          {mesCorto(m.mes)}
        </text>
      ))}
      {campanas.map((c, ci) =>
        c.mensual.map((m, mi) => {
          if (m.mm == null) return null;
          const x = PAD.left + mi * groupW + (groupW - barW * campanas.length) / 2 + ci * barW;
          return (
            <rect
              key={`${c.campana}-${m.mes}`}
              data-testid="comparar-barra"
              x={x}
              y={y(m.mm)}
              width={barW - 1}
              height={(m.mm / top) * innerH}
              fill={color(ci)}
            >
              <title>{`${c.campana} · ${mesCorto(m.mes)}: ${m.mm} mm`}</title>
            </rect>
          );
        }),
      )}
      {normal?.mensual.map((v, mi) =>
        v == null ? null : (
          <line
            // biome-ignore lint/suspicious/noArrayIndexKey: son 12 meses fijos
            key={mi}
            x1={PAD.left + mi * groupW + groupW * 0.1}
            x2={PAD.left + mi * groupW + groupW * 0.9}
            y1={y(v)}
            y2={y(v)}
            stroke="#111"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          >
            <title>{`${t('promedio')} · ${mesCorto(meses[mi]?.mes ?? '')}: ${v} mm`}</title>
          </line>
        ),
      )}
    </svg>
  );
}

/** Líneas con los mm acumulados día a día desde el inicio de cada campaña. */
export function AcumuladoChart({ campanas }: { campanas: CompararCampana[] }) {
  const t = useTranslations('comparar.lluvias');
  const dias = 366;
  const max = Math.max(10, ...campanas.map((c) => c.acumulado.at(-1) ?? 0));
  const top = Math.ceil(max / 100) * 100;
  const x = (i: number) => PAD.left + (i / (dias - 1)) * innerW;
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const inicio = campanas[0]?.mensual ?? [];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={t('acumuladoDescripcion')}
      className="h-auto w-full"
      data-testid="comparar-acumulado"
    >
      <title>{t('acumuladoDescripcion')}</title>
      <Grid top={top} y={y} />
      {[0, 3, 6, 9].map((mi) => (
        <text key={mi} x={x(mi * 30.5)} y={H - 8} textAnchor="start" fontSize="11" fill="#525252">
          {inicio[mi] ? mesCorto(inicio[mi].mes) : ''}
        </text>
      ))}
      {campanas.map((c, ci) =>
        c.acumulado.length === 0 ? null : (
          <polyline
            key={c.campana}
            data-testid="comparar-linea"
            fill="none"
            stroke={color(ci)}
            strokeWidth="2"
            points={c.acumulado.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}
          >
            <title>{`${c.campana}: ${c.acumulado.at(-1)} mm`}</title>
          </polyline>
        ),
      )}
    </svg>
  );
}
