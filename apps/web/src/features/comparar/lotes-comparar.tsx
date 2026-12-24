'use client';

import type { CompararAnalisis, CompararLotesResponse } from '@campos/shared/comparar';
import { MAX_LOTES_COMPARAR } from '@campos/shared/comparar';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { fmtFecha } from '@/features/clima/api';
import { ApiError } from '@/lib/api';
import { alternar, Chips, total, useLaboresTexto } from './actividad';
import { fetchCompararLotes } from './api';

const th = 'px-2 py-1 text-left font-medium';
const td = 'px-2 py-1 tabular-nums align-top';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; offline: boolean }
  | { kind: 'ready'; data: CompararLotesResponse };

const num = (v: number | null | undefined, unidad = '') =>
  v == null ? '—' : `${v.toLocaleString('es-AR')}${unidad}`;

/** Cambio entre el análisis anterior y el último ("+0,3"). */
function delta(ultimo: number | null, anterior: number | null): string {
  if (ultimo == null || anterior == null) return '';
  const d = Math.round((ultimo - anterior) * 100) / 100;
  if (d === 0) return '';
  return ` (${d > 0 ? '+' : ''}${d.toLocaleString('es-AR')})`;
}

function suelo(
  a: CompararAnalisis | null,
  ant: CompararAnalisis | null,
  k: keyof CompararAnalisis,
) {
  const v = a?.[k] as number | null | undefined;
  return v == null
    ? '—'
    : `${v.toLocaleString('es-AR')}${delta(v, (ant?.[k] as number | null) ?? null)}`;
}

/** Lotes del campo lado a lado: ficha, cultivo y rinde, rotación, suelo y actividad. */
export function LotesComparar({ campoId }: { campoId: string }) {
  const t = useTranslations('comparar.lotes');
  const ta = useTranslations('comparar.actividad');
  const labores = useLaboresTexto();
  const [ids, setIds] = useState<string[]>([]);
  const [campana, setCampana] = useState<string | undefined>(undefined);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const clave = `${ids.join(',')}|${campana ?? ''}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `clave` representa a ids y campaña
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const data = await fetchCompararLotes(campoId, ids, campana, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setState({ kind: 'ready', data });
        if (ids.length === 0) setIds(data.lotes.map((l) => l.loteId));
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
        }
      }
    })();
    return () => ctrl.abort();
  }, [campoId, clave]);

  if (state.kind === 'loading') {
    return (
      <p role="status" className="text-sm">
        {t('cargando')}
      </p>
    );
  }
  if (state.kind === 'error') {
    return (
      <p role="alert" className="text-sm text-tinta-2">
        {state.offline ? t('offline') : t('error')}
      </p>
    );
  }
  const d = state.data;
  const elegido = campana ?? d.campana;
  const filas: Array<[string, (l: CompararLotesResponse['lotes'][number]) => React.ReactNode]> = [
    ['superficie', (l) => num(l.superficieHa, ' ha')],
    ['tipoSuelo', (l) => l.tipoSuelo ?? '—'],
    ['aptitud', (l) => l.aptitud ?? '—'],
    [
      'cultivo',
      (l) =>
        l.cultivos.length === 0
          ? '—'
          : l.cultivos.map((c) => (
              <div key={c.cultivo}>
                <span className="font-medium">{c.cultivo}</span>
                {c.rindeKgHa != null && ` · ${num(c.rindeKgHa, ' kg/ha')}`}
                {c.fechaSiembra && (
                  <div className="text-xs text-tinta-2">
                    {ta('siembraCosecha', {
                      siembra: fmtFecha(c.fechaSiembra),
                      cosecha: c.fechaCosecha ? fmtFecha(c.fechaCosecha) : '—',
                    })}
                  </div>
                )}
              </div>
            )),
    ],
    [
      'laboresHechas',
      (l) =>
        total(l.laboresHechas) ? `${total(l.laboresHechas)} (${labores(l.laboresHechas)})` : '—',
    ],
    ['laboresPlanificadas', (l) => String(l.laboresPlanificadas)],
    ['visitas', (l) => String(l.visitas)],
    ['novedades', (l) => String(l.novedades)],
    ['sueloFecha', (l) => (l.sueloUltimo ? fmtFecha(l.sueloUltimo.fecha) : t('sinAnalisis'))],
    ['ph', (l) => suelo(l.sueloUltimo, l.sueloAnterior, 'ph')],
    ['mo', (l) => suelo(l.sueloUltimo, l.sueloAnterior, 'moPct')],
    ['fosforo', (l) => suelo(l.sueloUltimo, l.sueloAnterior, 'pPpm')],
    ['nitratos', (l) => suelo(l.sueloUltimo, l.sueloAnterior, 'nNitratosPpm')],
  ];
  const rotacion = [...new Set(d.lotes.flatMap((l) => l.historial.map((h) => h.campana)))]
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 6);

  return (
    <div className="space-y-4" data-testid="comparar-lotes">
      <p className="text-sm text-tinta-2">{t('intro')}</p>
      <Chips
        legend={t('elegirLotes', { n: MAX_LOTES_COMPARAR })}
        testId="comparar-lote-chip"
        opciones={d.lotesDisponibles.map((l) => ({ id: l.loteId, label: l.nombre }))}
        elegidas={ids}
        max={MAX_LOTES_COMPARAR}
        onToggle={(id) => setIds((p) => alternar(p, id, MAX_LOTES_COMPARAR))}
      />
      <Chips
        legend={t('elegirCampana')}
        testId="comparar-campana-chip"
        opciones={d.disponibles.map((c) => ({ id: c, label: c }))}
        elegidas={[elegido]}
        max={1}
        onToggle={(c) => setCampana(c === d.campana ? campana : c)}
      />
      {d.lotesDisponibles.length < 2 ? (
        <p className="text-sm text-tinta-2">{t('pocosLotes')}</p>
      ) : (
        <>
          <div className="overflow-auto">
            <table className="w-full text-sm" data-testid="comparar-lotes-tabla">
              <thead>
                <tr>
                  <th className={th}>{t('campanaTitulo', { campana: d.campana })}</th>
                  {d.lotes.map((l) => (
                    <th key={l.loteId} className={th}>
                      {l.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map(([k, f]) => (
                  <tr key={k} className="border-t">
                    <th scope="row" className={`${td} text-left font-medium`}>
                      {t(`fila.${k}` as never)}
                    </th>
                    {d.lotes.map((l) => (
                      <td key={l.loteId} className={td}>
                        {f(l)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-auto">
            <table className="w-full text-sm" data-testid="comparar-rotacion">
              <caption className="pb-1 text-left text-xs text-tinta-2">{t('rotacion')}</caption>
              <thead>
                <tr>
                  <th className={th}>{t('fila.campana')}</th>
                  {d.lotes.map((l) => (
                    <th key={l.loteId} className={th}>
                      {l.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rotacion.map((c) => (
                  <tr key={c} className="border-t">
                    <td className={`${td} font-medium`}>{c}</td>
                    {d.lotes.map((l) => {
                      const hs = l.historial.filter((h) => h.campana === c);
                      return (
                        <td key={l.loteId} className={td}>
                          {hs.length
                            ? hs
                                .map(
                                  (h) =>
                                    `${h.cultivo}${h.rindeKgHa != null ? ` ${num(h.rindeKgHa)} kg/ha` : ''}`,
                                )
                                .join(', ')
                            : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-tinta-2">{t('explica')}</p>
        </>
      )}
    </div>
  );
}
