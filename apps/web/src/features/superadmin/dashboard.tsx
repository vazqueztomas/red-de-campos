'use client';

import {
  EXPORT_KINDS,
  STATS_METRICAS,
  type StatsPeriodo,
  type StatsResponse,
} from '@campos/shared/superadmin';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { BarSeries, bucketLabel, Funnel, StatTile } from './charts';
import { exportUrl, superAdminApi } from './client';
import { card } from './shell';

const PERIODOS: StatsPeriodo[] = ['dia', 'semana', 'mes'];
const TOTALES = [
  'usuarios',
  'campos',
  'lluvias',
  'accesosVigentes',
  'solicitudesPendientes',
  'reportesAbiertos',
  'usuariosSuspendidos',
  'camposOcultos',
] as const;
const AVISO = new Set(['solicitudesPendientes', 'reportesAbiertos']);

export function SuperAdminDashboard() {
  const t = useTranslations('superadmin');
  const [periodo, setPeriodo] = useState<StatsPeriodo>('dia');
  const [data, setData] = useState<StatsResponse | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setError(false);
    superAdminApi
      .stats(periodo)
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [periodo]);

  if (error) return <p role="alert">{t('error')}</p>;
  if (!data) return <p>{t('loading')}</p>;
  const buckets = data.serie.map((p) => p.bucket);

  return (
    <div className="flex flex-col gap-6" data-testid="superadmin-dashboard">
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t('dashboard.totalesTitle')}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TOTALES.map((k) => (
            <StatTile
              key={k}
              label={t(`dashboard.totales.${k}`)}
              value={data.totales[k]}
              tone={AVISO.has(k) ? 'aviso' : undefined}
            />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t('dashboard.seriesTitle')}</h2>
          <fieldset className="flex flex-wrap gap-1 text-sm">
            <legend className="sr-only">{t('dashboard.periodo')}</legend>
            {PERIODOS.map((p) => (
              <label
                key={p}
                className={`flex min-h-11 cursor-pointer items-center rounded border-[1.5px] px-3 font-semibold ${
                  p === periodo
                    ? 'border-tinta bg-tinta text-fondo'
                    : 'border-linea-fuerte bg-superficie'
                }`}
              >
                <input
                  type="radio"
                  name="periodo"
                  value={p}
                  checked={p === periodo}
                  onChange={() => setPeriodo(p)}
                  className="sr-only"
                />
                {t(`dashboard.periodos.${p}`)}
              </label>
            ))}
          </fieldset>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {STATS_METRICAS.map((m) => (
            <div key={m} className={card}>
              <BarSeries
                testId={`serie-${m}`}
                title={t(`dashboard.metricas.${m}`)}
                values={data.serie.map((p) => p[m])}
                buckets={buckets}
                periodo={periodo}
                unit={t(`dashboard.metricas.${m}`).toLowerCase()}
                total={t('dashboard.enRango', { n: data.enRango[m] })}
              />
              {m === 'activos' && (
                <p className="mt-1 text-xs text-tinta-2">{t('dashboard.activosNota')}</p>
              )}
            </div>
          ))}
        </div>
        <details className={card}>
          <summary className="cursor-pointer font-semibold">{t('dashboard.tabla')}</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-right text-sm tabular-nums">
              <thead>
                <tr>
                  <th className="p-1 text-left">{t('dashboard.fecha')}</th>
                  {STATS_METRICAS.map((m) => (
                    <th key={m} className="p-1">
                      {t(`dashboard.metricas.${m}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.serie.map((p) => (
                  <tr key={p.bucket} className="border-t border-linea">
                    <td className="p-1 text-left">{bucketLabel(p.bucket, periodo, true)}</td>
                    {STATS_METRICAS.map((m) => (
                      <td key={m} className="p-1">
                        {p[m]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className={`${card} flex flex-col gap-3`}>
        <h2 className="text-lg font-semibold">{t('dashboard.embudoTitle')}</h2>
        <Funnel
          steps={(['visitas', 'registros', 'conCampo', 'conLluvia'] as const).map((k) => ({
            label: t(`dashboard.embudo.${k}`),
            value: data.embudo[k],
          }))}
          pctLabel={(pct) => t('dashboard.embudoPct', { pct })}
        />
        <p className="text-xs text-tinta-2">{t('dashboard.embudoNota')}</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t('dashboard.exportTitle')}</h2>
        <div className="flex flex-wrap gap-2">
          {EXPORT_KINDS.map((k) => (
            <a
              key={k}
              href={exportUrl(k)}
              className="inline-flex min-h-11 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 font-semibold"
              download
            >
              {t(`dashboard.export.${k}`)}
            </a>
          ))}
        </div>
        <p className="text-xs text-tinta-2">{t('dashboard.exportNota')}</p>
      </section>
    </div>
  );
}
