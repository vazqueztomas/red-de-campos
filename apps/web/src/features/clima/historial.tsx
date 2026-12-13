'use client';

import type { Agrupacion, ClimaPeriodo, ClimaResponse } from '@campos/shared/clima';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { etiquetaPeriodo, fetchClima, fmtFecha, hoyAr, restarDias } from './api';

const RANGOS = [90, 365, 365 * 3, 365 * 5, 365 * 10] as const;
type Rango = (typeof RANGOS)[number];
const AGRUPACIONES: Agrupacion[] = ['dia', 'semana', 'mes', 'campana'];

type State =
  | { kind: 'loading' }
  | { kind: 'error'; offline: boolean }
  | { kind: 'ready'; data: ClimaResponse };

const select =
  'min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 py-2 text-sm';
const th = 'px-2 py-1 text-left font-medium';
const td = 'px-2 py-1 tabular-nums';

/** Historial de clima del campo por día, semana, mes o campaña (lluvia combinada + estimación). */
export function HistorialClima({ campoId }: { campoId: string }) {
  const t = useTranslations('clima');
  const [agrupar, setAgrupar] = useState<Agrupacion>('mes');
  const [rango, setRango] = useState<Rango>(365);
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const ctrl = new AbortController();
    const hasta = hoyAr();
    setState({ kind: 'loading' });
    (async () => {
      try {
        const data = await fetchClima(
          campoId,
          { desde: restarDias(hasta, rango - 1), hasta, agrupar },
          ctrl.signal,
        );
        if (!ctrl.signal.aborted) setState({ kind: 'ready', data });
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
        }
      }
    })();
    return () => ctrl.abort();
  }, [campoId, agrupar, rango]);

  return (
    <section className="space-y-3" data-testid="historial-clima">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg font-semibold">{t('historial.titulo')}</h2>
        <div className="flex flex-wrap gap-2">
          <label className="flex flex-col text-xs text-tinta-2">
            {t('historial.agrupar')}
            <select
              value={agrupar}
              onChange={(e) => setAgrupar(e.target.value as Agrupacion)}
              className={select}
              data-testid="clima-agrupar"
            >
              {AGRUPACIONES.map((a) => (
                <option key={a} value={a}>
                  {t(`historial.${a}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-xs text-tinta-2">
            {t('historial.rango')}
            <select
              value={rango}
              onChange={(e) => setRango(Number(e.target.value) as Rango)}
              className={select}
              data-testid="clima-rango"
            >
              {RANGOS.map((r) => (
                <option key={r} value={r}>
                  {r === 90 ? t('historial.dias90') : t('historial.anios', { n: r / 365 })}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {state.kind === 'loading' && (
        <p role="status" className="text-sm">
          {t('cargando')}
        </p>
      )}
      {state.kind === 'error' && (
        <p role="alert" className="text-sm text-tinta-2">
          {state.offline ? t('offline') : t('error')}
        </p>
      )}
      {state.kind === 'ready' && <Contenido data={state.data} />}
    </section>
  );
}

function Contenido({ data }: { data: ClimaResponse }) {
  const t = useTranslations('clima');
  if (data.estado === 'cargando') return <p className="text-sm text-tinta-2">{t('preparando')}</p>;
  if (data.serie.length === 0)
    return <p className="text-sm text-tinta-2">{t('historial.vacio')}</p>;
  const filas = [...data.serie].reverse();
  return (
    <>
      <ClimaChart data={data} />
      {data.incluyePluviometros && <p className="text-xs text-tinta-2">{t('historial.explica')}</p>}
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm" data-testid="clima-tabla">
          <thead className="sticky top-0 bg-fondo">
            <tr>
              <th className={th}>{t('historial.periodo')}</th>
              <th className={th}>{t('historial.lluvia')}</th>
              {data.incluyePluviometros && <th className={th}>{t('historial.pluviometro')}</th>}
              {data.incluyePluviometros && <th className={th}>{t('historial.estimada')}</th>}
              <th className={th}>{t('historial.tmax')}</th>
              <th className={th}>{t('historial.tmin')}</th>
              <th className={th}>{t('historial.humedad')}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((p) => (
              <tr key={p.periodo} className="border-t" data-testid="clima-fila">
                <td className={td}>{etiquetaPeriodo(p.periodo, data.agrupar)}</td>
                <td className={td}>
                  {p.lluviaMm ?? '—'}
                  {data.incluyePluviometros && p.diasEstimados > 0 && (
                    <span className="ml-1 rounded bg-aviso px-1 text-xs text-aviso-tinta">
                      {data.agrupar === 'dia'
                        ? t('historial.estimada')
                        : t('historial.estimadoMarca', { n: p.diasEstimados })}
                    </span>
                  )}
                </td>
                {data.incluyePluviometros && <td className={td}>{p.lluviaPluviometroMm ?? '—'}</td>}
                {data.incluyePluviometros && <td className={td}>{p.lluviaEstimadaMm ?? '—'}</td>}
                <td className={td}>{p.tmaxProm ?? '—'}</td>
                <td className={td}>{p.tminProm ?? '—'}</td>
                <td className={td}>
                  {p.humedadSuperficialProm == null
                    ? '—'
                    : Math.round(p.humedadSuperficialProm * 100)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-tinta-2">
        {t('fuente', {
          nombre: data.fuente.nombre,
          resolucion: data.fuente.resolucion,
          licencia: data.fuente.licencia,
        })}{' '}
        {data.actualizadoHasta && t('actualizado', { fecha: fmtFecha(data.actualizadoHasta) })}
      </p>
    </>
  );
}

const W = 640;
const H = 240;
const PAD = { top: 12, right: 8, bottom: 28, left: 40 };
const C_PLUV = '#15803d';
const C_EST = '#86b7a0';
const C_LINEA = '#1d4ed8';

/** Barras: lo cargado (oscuro) + lo completado con estimación (claro); línea: estimación total. */
export function ClimaChart({ data }: { data: ClimaResponse }) {
  const t = useTranslations('clima.historial');
  const s = data.serie;
  const max = Math.max(10, ...s.map((p) => Math.max(p.lluviaMm ?? 0, p.lluviaEstimadaMm ?? 0)));
  const step = max > 500 ? 250 : max > 100 ? 50 : 10;
  const top = Math.ceil(max / step) * step;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / s.length;
  const barW = Math.max(1, slot * 0.8);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const cada = Math.ceil(s.length / 8);
  const resumen = s
    .slice(-6)
    .map((p) => `${etiquetaPeriodo(p.periodo, data.agrupar)} ${p.lluviaMm ?? 0} mm`)
    .join('; ');
  const alt = t('alt', { agrupar: t(data.agrupar).toLowerCase(), resumen });
  const linea = data.incluyePluviometros
    ? s
        .map((p, i) =>
          p.lluviaEstimadaMm == null
            ? null
            : `${PAD.left + i * slot + slot / 2},${y(p.lluviaEstimadaMm)}`,
        )
        .filter(Boolean)
        .join(' ')
    : '';

  return (
    <figure className="space-y-2" data-testid="clima-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={alt} className="h-auto w-full">
        <title>{alt}</title>
        {[0, 0.5, 1].map((f) => {
          const v = Math.round(top * f);
          return (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="#d4d4d4" />
              <text x={PAD.left - 4} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#525252">
                {v}
              </text>
            </g>
          );
        })}
        {s.map((p, i) => (
          <Barra key={p.periodo} p={p} x={PAD.left + i * slot + (slot - barW) / 2} w={barW} y={y} />
        ))}
        {linea && <polyline points={linea} fill="none" stroke={C_LINEA} strokeWidth="1.5" />}
        {s.map((p, i) =>
          i % cada === 0 ? (
            <text
              key={`l-${p.periodo}`}
              x={PAD.left + i * slot + slot / 2}
              y={H - 8}
              textAnchor="middle"
              fontSize="11"
              fill="#525252"
            >
              {etiquetaPeriodo(p.periodo, data.agrupar)}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption className="flex flex-wrap gap-3 text-xs text-tinta-2">
        {data.incluyePluviometros && <Leyenda color={C_PLUV} texto={t('leyendaPluv')} />}
        <Leyenda color={C_EST} texto={t('leyendaEst')} />
        {data.incluyePluviometros && <Leyenda color={C_LINEA} texto={t('leyendaLinea')} linea />}
      </figcaption>
    </figure>
  );
}

function Barra({
  p,
  x,
  w,
  y,
}: {
  p: ClimaPeriodo;
  x: number;
  w: number;
  y: (v: number) => number;
}) {
  const total = p.lluviaMm ?? 0;
  const pluv = Math.min(total, p.lluviaPluviometroMm ?? 0);
  return (
    <g data-testid="clima-barra">
      {total > pluv && (
        <rect x={x} y={y(total)} width={w} height={y(pluv) - y(total)} fill={C_EST} />
      )}
      {pluv > 0 && <rect x={x} y={y(pluv)} width={w} height={y(0) - y(pluv)} fill={C_PLUV} />}
    </g>
  );
}

function Leyenda({ color, texto, linea }: { color: string; texto: string; linea?: boolean }) {
  return (
    <span className="flex items-center gap-1">
      <span
        aria-hidden="true"
        className={linea ? 'inline-block h-0.5 w-4' : 'inline-block h-3 w-3 rounded-sm'}
        style={{ background: color }}
      />
      {texto}
    </span>
  );
}
