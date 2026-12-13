'use client';

import type { ClimaResumen } from '@campos/shared/clima';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { fetchClimaResumen, fmtFecha } from './api';

type State =
  { kind: 'loading' } | { kind: 'error'; offline: boolean } | { kind: 'ready'; data: ClimaResumen };

const pct = (v: number | null) => (v == null ? '—' : String(Math.round(v * 100)));

/**
 * "Condiciones previas": cómo venía la zona antes de una fecha (lluvia reciente contra la normal,
 * días desde la última lluvia fuerte, humedad del suelo). Para quien va a muestrear.
 */
export function CondicionesPrevias({ campoId, fecha }: { campoId: string; fecha?: string }) {
  const t = useTranslations('clima');
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ kind: 'loading' });
    (async () => {
      try {
        const data = await fetchClimaResumen(campoId, fecha, ctrl.signal);
        if (!ctrl.signal.aborted) setState({ kind: 'ready', data });
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
        }
      }
    })();
    return () => ctrl.abort();
  }, [campoId, fecha]);

  return (
    <section
      className="space-y-3 rounded border-[1.5px] bg-superficie p-3"
      data-testid="condiciones-previas"
    >
      <header>
        <h2 className="text-lg font-semibold">{t('previas.titulo')}</h2>
        <p className="text-sm text-tinta-2">{t('previas.subtitulo')}</p>
      </header>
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

function Contenido({ data }: { data: ClimaResumen }) {
  const t = useTranslations('clima');
  if (data.estado === 'cargando') {
    return <p className="text-sm text-tinta-2">{t('preparando')}</p>;
  }
  return (
    <>
      <ul className="grid grid-cols-3 gap-2">
        {data.ventanas.map((v) => (
          <li key={v.dias} className="rounded bg-black/5 p-2" data-testid={`ventana-${v.dias}`}>
            <p className="text-xs text-tinta-2">{t('previas.ventana', { dias: v.dias })}</p>
            <p className="font-display text-xl font-bold tabular-nums">
              {v.lluviaMm == null ? '—' : `${Math.round(v.lluviaMm)} mm`}
            </p>
            <p className="text-xs text-tinta-2">
              {v.lluviaNormalMm == null
                ? t('previas.sinNormal')
                : t('previas.normal', { mm: Math.round(v.lluviaNormalMm) })}
            </p>
            {data.incluyePluviometros && (
              <p className="text-xs text-tinta-2">
                {t('previas.estimados', { n: v.diasEstimados })}
              </p>
            )}
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-tinta-2">{t('previas.lluviaFuerte')}</dt>
          <dd data-testid="lluvia-fuerte">
            {data.ultimaLluviaFuerte && data.diasDesdeLluviaFuerte != null
              ? t('previas.lluviaFuerteValor', {
                  dias: data.diasDesdeLluviaFuerte,
                  fecha: fmtFecha(data.ultimaLluviaFuerte),
                })
              : t('previas.sinLluviaFuerte')}
          </dd>
        </div>
        <div>
          <dt className="text-tinta-2">{t('previas.tmedia')}</dt>
          <dd>{data.tmediaProm30 == null ? '—' : `${data.tmediaProm30} °C`}</dd>
        </div>
        <div>
          <dt className="text-tinta-2">{t('previas.humedadSup')}</dt>
          <dd>
            {t('previas.humedadValor', {
              actual: pct(data.humedadSuperficial.actual),
              antes: pct(data.humedadSuperficial.hace30Dias),
            })}
          </dd>
        </div>
        <div>
          <dt className="text-tinta-2">{t('previas.humedadRaiz')}</dt>
          <dd>
            {t('previas.humedadValor', {
              actual: pct(data.humedadRaices.actual),
              antes: pct(data.humedadRaices.hace30Dias),
            })}
          </dd>
        </div>
      </dl>
      <Pie data={data} />
    </>
  );
}

function Pie({ data }: { data: ClimaResumen }) {
  const t = useTranslations('clima');
  return (
    <p className="text-xs text-tinta-2">
      {!data.incluyePluviometros && <span className="block">{t('previas.regional')}</span>}
      {t('fuente', {
        nombre: data.fuente.nombre,
        resolucion: data.fuente.resolucion,
        licencia: data.fuente.licencia,
      })}{' '}
      {data.actualizadoHasta && t('actualizado', { fecha: fmtFecha(data.actualizadoHasta) })}
    </p>
  );
}
