'use client';

import type { CampoDatosPublicos, PublicoLluviasCampana } from '@campos/shared/campos';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { fmtFecha } from '@/features/clima/api';
import { LluviaChart } from '@/features/ficha/lluvia-chart';
import { api } from '@/lib/api';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: CampoDatosPublicos };

const serie = (s: PublicoLluviasCampana) => [{ ...s, pluviometroId: null }];

/**
 * Ficha pública: lluvias (y cultivos) que el responsable eligió mostrar sin pedir acceso. Solo se
 * monta si `datosPublicos` no es `nada`; los datos vienen de `GET /campos/:id/publico`.
 */
export function DatosPublicosBloque({ campoId }: { campoId: string }) {
  const t = useTranslations('campo.publica.datos');
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ kind: 'loading' });
    api<CampoDatosPublicos>(`/campos/${campoId}/publico`, { signal: ctrl.signal })
      .then((data) => !ctrl.signal.aborted && setState({ kind: 'ready', data }))
      .catch(() => !ctrl.signal.aborted && setState({ kind: 'error' }));
    return () => ctrl.abort();
  }, [campoId]);

  return (
    <section
      className="space-y-3 rounded-sm border-[1.5px] border-linea bg-tarjeta p-3"
      data-testid="datos-publicos"
    >
      <header>
        <h2 className="text-lg font-semibold">{t('titulo')}</h2>
        <p className="text-sm text-tinta-2">{t('ayuda')}</p>
      </header>
      {state.kind === 'loading' && (
        <p role="status" className="text-sm">
          {t('cargando')}
        </p>
      )}
      {state.kind === 'error' && (
        <p role="alert" className="text-sm text-tinta-2">
          {t('error')}
        </p>
      )}
      {state.kind === 'ready' && <Contenido data={state.data} />}
    </section>
  );
}

function Contenido({ data }: { data: CampoDatosPublicos }) {
  const t = useTranslations('campo.publica.datos');
  const { actual, anterior, ultimas } = data.lluvias;
  const mm = (n: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(n);
  const sinLluvias = actual.total.mmTotal === 0 && ultimas.length === 0;
  return (
    <>
      <div>
        <h3 className="font-medium">{t('lluvias', { campana: actual.campana })}</h3>
        {sinLluvias ? (
          <p className="text-sm text-tinta-2">{t('sinLluvias')}</p>
        ) : (
          <>
            <p className="font-display text-lg font-bold tabular-nums">
              {t('total', { mm: mm(actual.total.mmTotal), dias: actual.total.diasConLluvia })}
            </p>
            <LluviaChart series={serie(actual)} campana={actual.campana} sinNombre />
            {anterior.total.mmTotal > 0 && (
              <p className="text-sm text-tinta-2">
                {t('anterior', { campana: anterior.campana, mm: mm(anterior.total.mmTotal) })}
              </p>
            )}
          </>
        )}
      </div>
      {ultimas.length > 0 && (
        <div>
          <h3 className="font-medium">{t('ultimas')}</h3>
          <ul className="text-sm">
            {ultimas.map((l) => (
              <li key={l.fecha} className="flex justify-between border-b py-1 tabular-nums">
                <span>{fmtFecha(l.fecha)}</span>
                <span>{mm(l.mm)} mm</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.cultivos && (
        <div>
          <h3 className="font-medium">{t('cultivos')}</h3>
          {data.cultivos.length === 0 ? (
            <p className="text-sm text-tinta-2">{t('sinCultivos')}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {data.cultivos.map((c) => (
                <li key={c} className="rounded-full border px-3 py-1 text-sm">
                  {c}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
