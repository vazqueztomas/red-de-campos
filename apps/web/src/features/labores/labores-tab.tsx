'use client';

import {
  LABOR_TIPOS,
  type Labor,
  type LaboresResponse,
  type LaborInput,
} from '@campos/shared/labores';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fmtFecha } from '@/features/clima/api';
import { flushTodo } from '@/features/outbox/flush-all';
import { ApiError } from '@/lib/api';
import {
  descartarLabor,
  enqueueLabor,
  guardarCacheLabores,
  leerCacheLabores,
} from '@/lib/offline/labores';
import { borrarLabor, fetchLabores } from './api';
import { Calendario } from './calendario';
import { LaborForm, type LoteOpcion } from './labor-form';
import { useLaboresPendientes } from './use-labores-pendientes';
import { hoyLocal, TIPO_COLOR } from './util';

type Vista = 'lista' | 'calendario';
type State = { kind: 'loading' } | { kind: 'ready'; data: LaboresResponse; offline: boolean };

function aInput(l: Labor, over: Partial<LaborInput> = {}): LaborInput {
  return {
    loteId: l.loteId,
    tipo: l.tipo,
    estado: l.estado,
    fecha: l.fecha,
    fechaFin: l.fechaFin,
    cultivo: l.cultivo,
    nota: l.nota,
    detalle: l.detalle,
    ...over,
  };
}

/** Pestaña "Labores": calendario y lista de labores por lote y campaña. */
export function LaboresTab({
  campoId,
  lotes,
  puedeEscribir,
}: {
  campoId: string;
  lotes: LoteOpcion[];
  puedeEscribir: boolean;
}) {
  const t = useTranslations('labores');
  const [campana, setCampana] = useState<string | undefined>();
  const [loteId, setLoteId] = useState('');
  const [vista, setVista] = useState<Vista>('lista');
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [form, setForm] = useState<{ fecha?: string } | null>(null);
  const [recarga, setRecarga] = useState(0);
  const pendientes = useLaboresPendientes(campoId);
  const nPend = pendientes.length;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `recarga` fuerza el pedido; `nPend` recarga al enviarse la cola
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const data = await fetchLabores(campoId, campana, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setState({ kind: 'ready', data, offline: false });
        if (campana === undefined) {
          setCampana(data.campanaActual);
          void guardarCacheLabores(campoId, data).catch(() => {});
        }
      } catch (err) {
        if (ctrl.signal.aborted) return;
        const cache =
          err instanceof ApiError && err.status === 0 ? await leerCacheLabores(campoId) : null;
        if (cache) {
          setState({ kind: 'ready', data: cache.data, offline: true });
          setCampana((c) => c ?? cache.data.campanaActual);
        } else {
          setState({
            kind: 'ready',
            data: { labores: [], campanas: [], campanaActual: '' },
            offline: true,
          });
        }
      }
    })();
    return () => ctrl.abort();
  }, [campoId, campana, recarga, nPend]);

  const nombres = useMemo(() => new Map(lotes.map((l) => [l.id, l.name])), [lotes]);

  const visibles = useMemo(() => {
    if (state.kind !== 'ready') return [];
    const delServidor = state.data.labores.filter((l) => !pendientes.some((p) => p.id === l.id));
    const delCelu: Labor[] = pendientes.map((p) => ({
      id: p.id,
      campoId,
      loteId: p.input.loteId,
      loteNombre: nombres.get(p.input.loteId) ?? '',
      campana: '',
      tipo: p.input.tipo,
      estado: p.input.estado,
      fecha: p.input.fecha,
      fechaFin: p.input.fechaFin ?? null,
      cultivo: p.input.cultivo ?? null,
      nota: p.input.nota,
      detalle: p.input.detalle,
      createdAt: new Date(p.createdAt).toISOString(),
    }));
    return [...delServidor, ...delCelu]
      .filter((l) => !loteId || l.loteId === loteId)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
  }, [state, pendientes, nombres, loteId, campoId]);

  const sinEnviar = useMemo(() => new Set(pendientes.map((p) => p.id)), [pendientes]);

  async function marcarHecha(l: Labor) {
    await enqueueLabor(l.id, campoId, aInput(l, { estado: 'hecha' }));
    void flushTodo();
  }

  async function borrar(l: Labor) {
    if (sinEnviar.has(l.id)) await descartarLabor(l.id);
    try {
      await borrarLabor(campoId, l.id);
    } catch {
      // Sin conexión: la labor queda en el servidor hasta que se pueda borrar.
    }
    setRecarga((n) => n + 1);
  }

  const alCerrarForm = useCallback(() => setForm(null), []);

  return (
    <div className="space-y-4" data-testid="tab-labores">
      <div>
        <h2 className="text-lg font-semibold">{t('titulo')}</h2>
        <p className="text-sm text-tinta-2">{t('intro')}</p>
      </div>

      {state.kind === 'loading' && (
        <p role="status" className="text-sm">
          {t('cargando')}
        </p>
      )}
      {state.kind === 'ready' && (
        <>
          {state.offline && (
            <p role="status" className="text-sm text-tinta-2">
              {t('offline')}
            </p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            {state.data.campanas.length > 1 && (
              <label className="text-xs text-tinta-2">
                {t('campana')}
                <select
                  className="mt-1 block min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 text-base text-tinta"
                  value={campana ?? ''}
                  onChange={(e) => setCampana(e.target.value)}
                >
                  {state.data.campanas.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {lotes.length > 1 && (
              <label className="text-xs text-tinta-2">
                {t('lote')}
                <select
                  className="mt-1 block min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3 text-base text-tinta"
                  value={loteId}
                  onChange={(e) => setLoteId(e.target.value)}
                >
                  <option value="">{t('todosLotes')}</option>
                  {lotes.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <fieldset aria-label={t('vista')} className="flex gap-1">
              {(['lista', 'calendario'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={vista === v}
                  onClick={() => setVista(v)}
                  className={`min-h-12 rounded border-[1.5px] px-4 text-sm ${
                    vista === v ? 'border-cultivo bg-cultivo text-white' : 'border-linea-fuerte'
                  }`}
                >
                  {t(`vistas.${v}`)}
                </button>
              ))}
            </fieldset>
          </div>

          <div className="flex flex-wrap gap-2" aria-hidden="true">
            {LABOR_TIPOS.map((x) => (
              <span key={x} className="inline-flex items-center gap-1 text-xs text-tinta-2">
                <span className={`h-2 w-2 rounded-full ${TIPO_COLOR[x].punto}`} />
                {t(`tipos.${x}`)}
              </span>
            ))}
          </div>

          {puedeEscribir && !form && (
            <button
              type="button"
              onClick={() => setForm({})}
              className="inline-flex min-h-14 items-center justify-center rounded bg-cultivo px-5 py-2 font-semibold text-white"
              data-testid="labor-nueva"
            >
              {t('nueva')}
            </button>
          )}
          {puedeEscribir && form && (
            <LaborForm
              campoId={campoId}
              lotes={lotes}
              fechaInicial={form.fecha}
              onListo={alCerrarForm}
              onCancelar={alCerrarForm}
            />
          )}

          {vista === 'calendario' && (
            <Calendario
              labores={visibles}
              inicial={visibles[0]?.fecha ?? hoyLocal()}
              onElegir={(fecha) => puedeEscribir && form && setForm({ fecha })}
            />
          )}

          {visibles.length === 0 ? (
            <p className="text-sm text-tinta-2" data-testid="labores-vacio">
              {puedeEscribir ? t('vacioEscribe') : t('vacio')}
            </p>
          ) : (
            <ul className="space-y-2" data-testid="labores-lista">
              {visibles.map((l) => (
                <li key={l.id} className="rounded border border-linea p-3" data-testid="labor-item">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${TIPO_COLOR[l.tipo].chip}`}
                    >
                      {t(`tipos.${l.tipo}`)}
                    </span>
                    <span
                      className={`text-xs ${l.estado === 'hecha' ? 'text-cultivo' : 'text-tinta-2'}`}
                    >
                      {t(`estados.${l.estado}`)}
                    </span>
                    {sinEnviar.has(l.id) && (
                      <span className="text-xs text-aviso-tinta">{t('sinEnviar')}</span>
                    )}
                  </div>
                  <p className="mt-1 font-medium">
                    {fmtFecha(l.fecha)}
                    {l.fechaFin && l.fechaFin !== l.fecha ? ` → ${fmtFecha(l.fechaFin)}` : ''}
                    {l.loteNombre ? ` · ${l.loteNombre}` : ''}
                  </p>
                  {(l.cultivo || Object.keys(l.detalle).length > 0) && (
                    <p className="text-sm text-tinta-2">
                      {[
                        l.cultivo,
                        ...Object.entries(l.detalle).map(
                          ([k, v]) => `${t(`detalle.${k}` as 'detalle.variedad')}: ${v}`,
                        ),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  {l.nota && <p className="text-sm">{l.nota}</p>}
                  {puedeEscribir && (
                    <div className="mt-2 flex gap-2">
                      {l.estado === 'planificada' && (
                        <button
                          type="button"
                          onClick={() => void marcarHecha(l)}
                          className="min-h-12 rounded border-[1.5px] border-linea-fuerte px-4 text-sm font-semibold"
                          data-testid="labor-hecha"
                        >
                          {t('marcarHecha')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void borrar(l)}
                        className="min-h-12 px-3 text-sm text-peligro underline"
                      >
                        {t('borrar')}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
