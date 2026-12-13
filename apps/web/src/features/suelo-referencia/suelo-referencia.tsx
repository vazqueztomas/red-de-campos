'use client';

import { describirCapacidadUso, type SueloReferencia } from '@campos/shared/suelo-referencia';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; offline: boolean }
  | { kind: 'ready'; data: SueloReferencia };

export function fetchSueloReferencia(campoId: string, signal?: AbortSignal) {
  return api<SueloReferencia>(`/campos/${campoId}/suelo-referencia`, { signal });
}

/**
 * Suelo de referencia (cartas de suelos del INTA). Con acceso muestra la unidad en la ubicación
 * real; sin acceso, las unidades predominantes alrededor del punto público.
 */
export function SueloReferenciaBloque({ campoId }: { campoId: string }) {
  const t = useTranslations('sueloReferencia');
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ kind: 'loading' });
    (async () => {
      try {
        const data = await fetchSueloReferencia(campoId, ctrl.signal);
        if (!ctrl.signal.aborted) setState({ kind: 'ready', data });
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
        }
      }
    })();
    return () => ctrl.abort();
  }, [campoId]);

  const data = state.kind === 'ready' ? state.data : null;

  return (
    <section
      className="space-y-3 rounded border-[1.5px] bg-superficie p-3"
      data-testid="suelo-referencia"
    >
      <header>
        <h2 className="text-lg font-semibold">{t('titulo')}</h2>
        {data && (
          <p className="text-sm text-tinta-2">
            {data.alcance === 'campo' ? t('subtituloCampo') : t('subtituloZona')}
          </p>
        )}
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
      {data && !data.disponible && <p className="text-sm text-tinta-2">{t('noDisponible')}</p>}
      {data?.disponible && (
        <>
          <ul className="space-y-3">
            {data.unidades.map((u) => {
              const desc = describirCapacidadUso(u.capacidadUso);
              return (
                <li
                  key={u.simbolo}
                  className="border-t border-tinta/10 pt-2 first:border-0 first:pt-0"
                >
                  <p className="font-medium">
                    {t('unidad', { simbolo: u.simbolo })}
                    {u.nombre ? ` · ${u.nombre}` : ''}
                    {u.porcentajeZona != null && (
                      <span className="ml-2 text-sm text-tinta-2">
                        {t('porcentajeZona', { pct: Math.round(u.porcentajeZona) })}
                      </span>
                    )}
                  </p>
                  {u.capacidadUso && (
                    <p className="text-sm">
                      {t('capacidadUso', { codigo: u.capacidadUso })}
                      {desc ? ` · ${desc}` : ''}
                    </p>
                  )}
                  {u.paisaje && (
                    <p className="text-sm text-tinta-2">{t('paisaje', { paisaje: u.paisaje })}</p>
                  )}
                  {u.componentes.length > 0 && (
                    <div className="mt-1">
                      <p className="text-sm font-medium">{t('componentes')}</p>
                      <ul className="text-sm">
                        {u.componentes.map((c) => (
                          <li key={`${c.serie}-${c.fase ?? ''}`}>
                            {t('componente', { serie: c.serie, pct: c.porcentaje })}
                            {c.taxonomia ? ` · ${c.taxonomia}` : ''}
                            {c.fase ? ` · ${c.fase}` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-tinta-2">
            <a href={data.fuente.url} target="_blank" rel="noreferrer" className="underline">
              {t('fuente', {
                nombre: data.fuente.nombre,
                escala: data.fuente.escala,
                licencia: data.fuente.licencia,
              })}
            </a>
          </p>
        </>
      )}
    </section>
  );
}
