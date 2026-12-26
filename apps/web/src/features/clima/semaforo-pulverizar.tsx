'use client';

import type { HoraPulverizarDto, NivelSemaforo, PulverizarDto } from '@campos/shared/pulverizar';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; offline: boolean }
  | { kind: 'ready'; data: PulverizarDto };

const COLOR: Record<NivelSemaforo, string> = {
  verde: 'bg-green-600',
  amarillo: 'bg-yellow-400',
  rojo: 'bg-red-600',
};

/** Hora local de Argentina (UTC−3), `HH`. */
const horaAr = (iso: string) =>
  String(new Date(new Date(iso).getTime() - 3 * 3_600_000).getUTCHours()).padStart(2, '0');

/**
 * Semáforo orientativo para pulverizar en la pestaña "Clima": viento, lluvia, humedad y
 * temperatura previstos, con el motivo de cada color y las próximas horas.
 */
export function SemaforoPulverizar({ campoId }: { campoId: string }) {
  const t = useTranslations('clima.pulverizar');
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ kind: 'loading' });
    (async () => {
      try {
        const data = await api<PulverizarDto>(`/campos/${campoId}/pulverizar`, {
          signal: ctrl.signal,
        });
        if (!ctrl.signal.aborted) setState({ kind: 'ready', data });
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
        }
      }
    })();
    return () => ctrl.abort();
  }, [campoId]);

  return (
    <section
      className="space-y-3 rounded border-[1.5px] bg-superficie p-3"
      data-testid="semaforo-pulverizar"
    >
      <header>
        <h2 className="text-lg font-semibold">{t('titulo')}</h2>
        <p className="text-sm text-tinta-2" data-testid="pulverizar-aviso">
          {t('aviso')}
        </p>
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

function Contenido({ data }: { data: PulverizarDto }) {
  const t = useTranslations('clima.pulverizar');
  if (!data.ahora) return <p className="text-sm text-tinta-2">{t('sinPronostico')}</p>;
  return (
    <>
      <div className="flex items-center gap-3" data-testid="pulverizar-ahora">
        <span
          aria-hidden="true"
          className={`size-10 shrink-0 rounded-full ${COLOR[data.ahora.nivel]}`}
        />
        <div>
          <p className="text-xs text-tinta-2">{t('ahora')}</p>
          <p className="font-display text-xl font-bold" data-testid="pulverizar-nivel">
            {t(`nivel.${data.ahora.nivel}`)}
          </p>
        </div>
      </div>
      <ul className="space-y-1" data-testid="pulverizar-motivos">
        {data.ahora.motivos.map((m) => (
          <li
            key={m.factor}
            className="flex items-start gap-2 text-sm"
            data-testid={`motivo-${m.factor}`}
          >
            <span
              aria-hidden="true"
              className={`mt-1 size-3 shrink-0 rounded-full ${COLOR[m.nivel]}`}
            />
            <span>
              <strong>{t(`factor.${m.factor}`)}</strong>{' '}
              <span className="tabular-nums">{t(`valor.${m.factor}`, { valor: m.valor })}</span>
              {' · '}
              {t(`motivo.${m.motivo}`)}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm" data-testid="pulverizar-ventana">
        {data.proximaVentana
          ? t('ventana', {
              desde: horaAr(data.proximaVentana.desde),
              hasta: horaAr(data.proximaVentana.hasta),
            })
          : t('sinVentana')}
      </p>
      <Tira horas={data.horas} />
      {data.fuente && (
        <p className="text-xs text-tinta-2">
          {t('fuente', { nombre: data.fuente.nombre, licencia: data.fuente.licencia })}
        </p>
      )}
    </>
  );
}

function Tira({ horas }: { horas: HoraPulverizarDto[] }) {
  const t = useTranslations('clima.pulverizar');
  return (
    <div>
      <p className="mb-1 text-xs text-tinta-2">{t('proximas')}</p>
      <ol className="flex gap-0.5 overflow-x-auto pb-1" data-testid="pulverizar-horas">
        {horas.slice(0, 24).map((h) => (
          <li key={h.t} className="flex w-7 shrink-0 flex-col items-center gap-0.5">
            <span
              role="img"
              aria-label={t('hora', { hora: horaAr(h.t), nivel: t(`nivel.${h.nivel}`) })}
              className={`h-6 w-full rounded-sm ${COLOR[h.nivel]}`}
            />
            <span className="text-[10px] text-tinta-2 tabular-nums">{horaAr(h.t)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
