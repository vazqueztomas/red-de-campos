'use client';

import type { CompararCamposResponse } from '@campos/shared/comparar';
import { MAX_CAMPOS_COMPARAR } from '@campos/shared/comparar';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { paths } from '@/lib/routes';
import { ActividadTabla, alternar, Chips } from './actividad';
import { fetchCompararCampos } from './api';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; offline: boolean }
  | { kind: 'ready'; data: CompararCamposResponse };

const th = 'px-2 py-1 text-left font-medium';
const td = 'px-2 py-1 tabular-nums align-top';

/** `/comparar`: mis campos lado a lado en una campaña (lluvia, superficie, cultivos, actividad). */
export function CompararCamposScreen() {
  const t = useTranslations('comparar.campos');
  const [ids, setIds] = useState<string[]>([]);
  const [campana, setCampana] = useState<string | undefined>(undefined);
  const [base, setBase] = useState<string | undefined>(undefined);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const clave = `${ids.join(',')}|${campana ?? ''}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `clave` representa a ids y campaña
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const data = await fetchCompararCampos(ids, campana, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setState({ kind: 'ready', data });
        setBase((b) => b ?? data.campana);
        if (ids.length === 0) setIds(data.campos.map((c) => c.campoId));
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
        }
      }
    })();
    return () => ctrl.abort();
  }, [clave]);

  const data = state.kind === 'ready' ? state.data : null;
  const elegido = campana ?? data?.campana;
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4" data-testid="comparar-campos-screen">
      <Link href={paths.home()} className="text-sm text-cultivo underline">
        {t('volver')}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t('titulo')}</h1>
        <p className="text-sm text-tinta-2">{t('intro')}</p>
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
      {data && elegido && (
        <>
          <Chips
            legend={t('elegirCampos', { n: MAX_CAMPOS_COMPARAR })}
            testId="comparar-campo-chip"
            opciones={data.disponibles.map((c) => ({ id: c.campoId, label: c.nombre }))}
            elegidas={ids}
            max={MAX_CAMPOS_COMPARAR}
            onToggle={(id) => setIds((p) => alternar(p, id, MAX_CAMPOS_COMPARAR))}
          />
          <Chips
            legend={t('elegirCampana')}
            testId="comparar-campana-chip"
            opciones={campanasOpciones(base ?? data.campana).map((c) => ({ id: c, label: c }))}
            elegidas={[elegido]}
            max={1}
            onToggle={(c) => setCampana(c)}
          />
          {data.estado === 'cargando' && <p className="text-sm text-tinta-2">{t('preparando')}</p>}
          {data.disponibles.length < 2 ? (
            <p className="text-sm text-tinta-2">{t('pocos')}</p>
          ) : (
            <>
              <div className="overflow-auto rounded border-[1.5px] bg-superficie p-2">
                <table className="w-full text-sm" data-testid="comparar-campos-tabla">
                  <thead>
                    <tr>
                      <th className={th}>{t('campanaTitulo', { campana: data.campana })}</th>
                      {data.campos.map((c) => (
                        <th key={c.campoId} className={th}>
                          <Link href={paths.campo(c.campoId)} className="underline">
                            {c.nombre}
                          </Link>
                          {c.zona && (
                            <div className="text-xs font-normal text-tinta-2">{c.zona}</div>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <Fila
                      etiqueta={t('lotes')}
                      valores={data.campos.map((c) => String(c.cantLotes))}
                    />
                    <Fila
                      etiqueta={t('hectareas')}
                      valores={data.campos.map((c) =>
                        c.haTotales == null ? '—' : `${c.haTotales.toLocaleString('es-AR')} ha`,
                      )}
                    />
                    <Fila
                      etiqueta={t('lluviaTotal')}
                      valores={data.campos.map((c) =>
                        c.lluvia.totalMm == null
                          ? '—'
                          : `${c.lluvia.totalMm.toLocaleString('es-AR')} mm${
                              c.lluvia.parcial ? ` (${t('enCurso')})` : ''
                            }`,
                      )}
                    />
                    <Fila
                      etiqueta={t('diasLluvia')}
                      valores={data.campos.map((c) =>
                        c.lluvia.diasConDato ? String(c.lluvia.diasConLluvia) : '—',
                      )}
                    />
                    <Fila
                      etiqueta={t('estimados')}
                      valores={data.campos.map((c) => String(c.lluvia.diasEstimados))}
                    />
                  </tbody>
                </table>
              </div>
              <ActividadTabla
                items={data.campos.map((c) => c.actividad)}
                etiquetas={data.campos.map((c) => c.nombre)}
                testId="comparar-campos-actividad"
              />
              <p className="text-xs text-tinta-2">{t('explica')}</p>
            </>
          )}
        </>
      )}
    </main>
  );
}

function Fila({ etiqueta, valores }: { etiqueta: string; valores: string[] }) {
  return (
    <tr className="border-t">
      <th scope="row" className={`${td} text-left font-medium`}>
        {etiqueta}
      </th>
      {valores.map((v, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: columnas fijas por campo
        <td key={i} className={td}>
          {v}
        </td>
      ))}
    </tr>
  );
}

/** La campaña mostrada y las 5 anteriores (el formato "2025/26" o "2026" según el país). */
function campanasOpciones(actual: string): string[] {
  const y = Number.parseInt(actual.slice(0, 4), 10);
  const conBarra = actual.includes('/');
  return Array.from({ length: 6 }, (_, i) => {
    const a = y - i;
    return conBarra ? `${a}/${String((a + 1) % 100).padStart(2, '0')}` : String(a);
  });
}
