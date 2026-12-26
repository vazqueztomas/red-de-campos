'use client';

import type { CompararCampana, CompararResponse } from '@campos/shared/comparar';
import { MAX_CAMPANAS_COMPARAR } from '@campos/shared/comparar';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { fmtFecha } from '@/features/clima/api';
import { ApiError } from '@/lib/api';
import { ActividadTabla } from './actividad';
import { fetchComparar } from './api';
import { AcumuladoChart, Leyenda, MensualChart } from './charts';
import { LotesComparar } from './lotes-comparar';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; offline: boolean }
  | { kind: 'ready'; data: CompararResponse };

const th = 'px-2 py-1 text-left font-medium';
const td = 'px-2 py-1 tabular-nums align-top';

/** Pestaña "Comparar": lluvias y cultivos de varias campañas lado a lado. */
export function CompararTab({ campoId }: { campoId: string }) {
  const t = useTranslations('comparar');
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [vista, setVista] = useState<'campanas' | 'lotes'>('campanas');
  const clave = elegidas.join(',');

  // biome-ignore lint/correctness/useExhaustiveDependencies: `clave` representa a `elegidas`
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const data = await fetchComparar(campoId, elegidas, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setState({ kind: 'ready', data });
        // La primera vez el servidor decide las campañas por defecto: las tomamos de la respuesta.
        if (elegidas.length === 0) setElegidas(data.campanas.map((c) => c.campana));
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
        }
      }
    })();
    return () => ctrl.abort();
  }, [campoId, clave]);

  function alternar(c: string) {
    setElegidas((prev) =>
      prev.includes(c)
        ? prev.length > 1
          ? prev.filter((x) => x !== c)
          : prev
        : prev.length < MAX_CAMPANAS_COMPARAR
          ? [...prev, c]
          : prev,
    );
  }

  return (
    <div className="space-y-6" data-testid="tab-comparar">
      <div>
        <h2 className="text-lg font-semibold">{t('titulo')}</h2>
        <p className="text-sm text-tinta-2">{t('intro')}</p>
      </div>
      <fieldset aria-label={t('vista')} className="flex gap-2 [&>button]:flex-1">
        {(['campanas', 'lotes'] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={vista === v}
            onClick={() => setVista(v)}
            data-testid={`comparar-vista-${v}`}
            className={`min-h-12 rounded border-[1.5px] px-4 text-sm font-semibold ${
              vista === v
                ? 'border-cultivo bg-cultivo text-white'
                : 'border-linea-fuerte bg-superficie'
            }`}
          >
            {t(`vistas.${v}`)}
          </button>
        ))}
      </fieldset>
      {vista === 'lotes' && <LotesComparar campoId={campoId} />}
      {vista === 'campanas' && state.kind === 'loading' && (
        <p role="status" className="text-sm">
          {t('cargando')}
        </p>
      )}
      {vista === 'campanas' && state.kind === 'error' && (
        <p role="alert" className="text-sm text-tinta-2">
          {state.offline ? t('offline') : t('error')}
        </p>
      )}
      {vista === 'campanas' && state.kind === 'ready' && (
        <Contenido data={state.data} elegidas={elegidas} onToggle={alternar} />
      )}
    </div>
  );
}

function Contenido({
  data,
  elegidas,
  onToggle,
}: {
  data: CompararResponse;
  elegidas: string[];
  onToggle: (c: string) => void;
}) {
  const t = useTranslations('comparar');
  const llena = elegidas.length >= MAX_CAMPANAS_COMPARAR;
  return (
    <>
      <fieldset className="space-y-1">
        <legend className="text-xs text-tinta-2">{t('elegir')}</legend>
        <div className="flex flex-wrap gap-2">
          {data.disponibles.map((c) => {
            const on = elegidas.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                disabled={!on && llena}
                onClick={() => onToggle(c)}
                data-testid="comparar-chip"
                className={`min-h-12 rounded-full border-[1.5px] px-4 text-sm ${
                  on
                    ? 'border-cultivo bg-cultivo text-white'
                    : 'border-linea-fuerte bg-superficie disabled:opacity-40'
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>
        {llena && (
          <p className="text-xs text-tinta-2">{t('maximo', { n: MAX_CAMPANAS_COMPARAR })}</p>
        )}
      </fieldset>

      {data.estado === 'cargando' && <p className="text-sm text-tinta-2">{t('preparando')}</p>}
      <Lluvias data={data} />
      <Cultivos data={data} />
      <Actividad data={data} />
      <p className="text-xs text-tinta-2">
        {t('fuente', { nombre: data.fuente.nombre, licencia: data.fuente.licencia })}
      </p>
    </>
  );
}

function diferencia(c: CompararCampana, anterior: CompararCampana | undefined): number | null {
  if (c.totalMm == null || !anterior || anterior.totalMm == null || anterior.totalMm === 0) {
    return null;
  }
  // Una campaña en curso se compara contra la anterior al mismo día.
  const ref = c.parcial ? (anterior.acumulado[c.acumulado.length - 1] ?? null) : anterior.totalMm;
  if (ref == null || ref === 0) return null;
  return Math.round(((c.totalMm - ref) / ref) * 100);
}

function Lluvias({ data }: { data: CompararResponse }) {
  const t = useTranslations('comparar.lluvias');
  const tc = useTranslations('comparar');
  // `anterior` = la campaña inmediatamente previa dentro de las elegidas, por etiqueta.
  const orden = [...data.campanas].sort((a, b) => a.campana.localeCompare(b.campana));
  const previa = (c: CompararCampana) => orden[orden.findIndex((x) => x.campana === c.campana) - 1];
  return (
    <section
      className="space-y-3 rounded border-[1.5px] bg-superficie p-4"
      data-testid="comparar-lluvias"
    >
      <h3 className="text-lg font-semibold">{t('titulo')}</h3>
      <Leyenda campanas={data.campanas} />
      <MensualChart campanas={data.campanas} normal={data.normal} />
      {data.normal ? (
        <p className="text-xs text-tinta-2">
          {t('normal', { n: data.normal.campanas, mm: Math.round(data.normal.totalMm) })}
        </p>
      ) : (
        <p className="text-xs text-tinta-2">{t('normalNo')}</p>
      )}
      <h4 className="text-sm font-medium">{t('acumuladoTitulo')}</h4>
      <AcumuladoChart campanas={data.campanas} />
      <div className="overflow-auto">
        <table className="w-full text-sm" data-testid="comparar-resumen">
          <thead>
            <tr>
              <th className={th}>{t('campana')}</th>
              <th className={th}>{t('total')}</th>
              <th className={th}>{t('difAnterior')}</th>
              <th className={th}>{t('dias')}</th>
            </tr>
          </thead>
          <tbody>
            {data.campanas.map((c) => {
              const dif = diferencia(c, previa(c));
              return (
                <tr key={c.campana} className="border-t" data-testid="comparar-fila">
                  <td className={td}>
                    {c.campana}
                    {c.parcial ? ` (${tc('enCurso')})` : ''}
                  </td>
                  <td className={td}>
                    {c.totalMm ?? t('sinDatos')}
                    {c.diasEstimados > 0 && (
                      <span className="ml-1 rounded bg-aviso px-1 text-xs text-aviso-tinta">
                        {t('estimado', { n: c.diasEstimados })}
                      </span>
                    )}
                  </td>
                  <td className={td}>{dif == null ? '—' : `${dif > 0 ? '+' : ''}${dif} %`}</td>
                  <td className={td}>{c.diasConDato ? c.diasConLluvia : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-tinta-2">{t('explica')}</p>
    </section>
  );
}

function Cultivos({ data }: { data: CompararResponse }) {
  const t = useTranslations('comparar.cultivos');
  const campanas = [...data.campanas].map((c) => c.campana);
  return (
    <section
      className="space-y-3 rounded border-[1.5px] bg-superficie p-4"
      data-testid="comparar-cultivos"
    >
      <h3 className="text-lg font-semibold">{t('titulo')}</h3>
      {data.lotes.length === 0 ? (
        <p className="text-sm text-tinta-2">{t('vacio')}</p>
      ) : (
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className={th}>{t('lote')}</th>
                {campanas.map((c) => (
                  <th key={c} className={th}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.lotes.map((l) => (
                <tr key={l.loteId} className="border-t" data-testid="comparar-lote">
                  <td className={`${td} font-medium`}>{l.nombre}</td>
                  {campanas.map((c) => {
                    const cs = l.cultivos.filter((x) => x.campana === c);
                    return (
                      <td key={c} className={td}>
                        {cs.length === 0
                          ? t('sinCultivo')
                          : cs.map((x) => (
                              <div key={x.cultivo} className="mb-1" data-testid="comparar-cultivo">
                                <div className="font-medium">{x.cultivo}</div>
                                {x.rindeKgHa != null && (
                                  <div>{t('rinde', { kg: Math.round(x.rindeKgHa) })}</div>
                                )}
                                {x.cicloMm != null && (
                                  <div className="text-xs text-tinta-2">
                                    {t(x.cicloEstimado ? 'cicloEstimado' : 'ciclo', {
                                      mm: Math.round(x.cicloMm),
                                    })}
                                  </div>
                                )}
                                {x.fechaSiembra && (
                                  <div className="text-xs text-tinta-2">
                                    {t('siembra', { fecha: fmtFecha(x.fechaSiembra) })}
                                  </div>
                                )}
                                {x.fechaCosecha && (
                                  <div className="text-xs text-tinta-2">
                                    {t('cosecha', { fecha: fmtFecha(x.fechaCosecha) })}
                                  </div>
                                )}
                              </div>
                            ))}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Actividad({ data }: { data: CompararResponse }) {
  const t = useTranslations('comparar.actividad');
  const items = data.actividad ?? [];
  if (items.length === 0) return null;
  return (
    <section
      className="space-y-3 rounded border-[1.5px] bg-superficie p-4"
      data-testid="comparar-actividad-seccion"
    >
      <h3 className="text-lg font-semibold">{t('titulo')}</h3>
      <ActividadTabla items={items} etiquetas={items.map((a) => a.campana)} />
      <p className="text-xs text-tinta-2">{t('explica')}</p>
    </section>
  );
}
