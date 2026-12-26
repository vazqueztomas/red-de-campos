'use client';

import {
  type Insumo,
  InsumoInput,
  MovimientoInput,
  STOCK_CATEGORIAS,
  type StockCategoria,
  type StockResponse,
  type StockTipo,
} from '@campos/shared/stock';
import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { fmtFecha } from '@/features/clima/api';
import { hoyLocal } from '@/features/labores/util';
import { ApiError } from '@/lib/api';
import {
  borrarInsumo,
  borrarMovimiento,
  fetchStock,
  guardarInsumo,
  guardarMovimiento,
} from './api';

interface LoteOpcion {
  id: string;
  name: string;
}
type State =
  | { kind: 'loading' }
  | { kind: 'ready'; data: StockResponse }
  | { kind: 'error'; offline: boolean };
type Panel =
  | { kind: 'insumo'; editar?: Insumo }
  | { kind: 'movimiento'; insumoId: string; tipo: StockTipo }
  | null;

const UNIDAD_SUGERIDA: Record<StockCategoria, string> = {
  gasoil: 'l',
  semillas: 'bolsas',
  quimicos: 'l',
  fertilizantes: 'kg',
  alambre: 'rollos',
  otro: 'unidades',
};

const num = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 3 });
const aNumero = (s: string) => (s.trim() === '' ? Number.NaN : Number(s.replace(',', '.')));

/** Pestaña "Stock": insumos del campo con su saldo, y entradas y salidas. Sin precios. */
export function StockTab({
  campoId,
  lotes,
  puedeEscribir,
}: {
  campoId: string;
  lotes: LoteOpcion[];
  puedeEscribir: boolean;
}) {
  const t = useTranslations('stock');
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const data = await fetchStock(campoId, signal);
        if (!signal?.aborted) setState({ kind: 'ready', data });
      } catch (err) {
        if (signal?.aborted) return;
        setState({ kind: 'error', offline: err instanceof ApiError && err.status === 0 });
      }
    },
    [campoId],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void cargar(ctrl.signal);
    return () => ctrl.abort();
  }, [cargar]);

  function mensaje(err: unknown): string {
    if (err instanceof ApiError && err.code === 'stock_insuficiente')
      return t('errores.insuficiente');
    if (err instanceof ApiError && err.status === 0) return t('errores.offline');
    return t('errores.generico');
  }

  async function borrarIns(i: Insumo) {
    if (!window.confirm(t('confirmarBorrarInsumo', { nombre: i.nombre }))) return;
    setError(null);
    try {
      await borrarInsumo(campoId, i.id);
      await cargar();
    } catch (err) {
      setError(mensaje(err));
    }
  }

  async function borrarMov(id: string) {
    setError(null);
    try {
      await borrarMovimiento(campoId, id);
      await cargar();
    } catch (err) {
      setError(mensaje(err));
    }
  }

  const data = state.kind === 'ready' ? state.data : null;

  return (
    <div className="space-y-4" data-testid="tab-stock">
      <div>
        <h2 className="text-lg font-semibold">{t('titulo')}</h2>
        <p className="text-sm text-tinta-2">{t('intro')}</p>
      </div>

      {state.kind === 'loading' && (
        <p role="status" className="text-sm">
          {t('cargando')}
        </p>
      )}
      {state.kind === 'error' && (
        <p role="alert" className="text-sm text-peligro">
          {state.offline ? t('errores.offlineLeer') : t('errores.generico')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}

      {data && (
        <>
          {puedeEscribir && !panel && (
            <button
              type="button"
              className={btnPrimary}
              data-testid="insumo-nuevo"
              onClick={() => setPanel({ kind: 'insumo' })}
            >
              {t('nuevoInsumo')}
            </button>
          )}
          {panel?.kind === 'insumo' && (
            <InsumoForm
              campoId={campoId}
              editar={panel.editar}
              onListo={() => {
                setPanel(null);
                void cargar();
              }}
              onCancelar={() => setPanel(null)}
              mensaje={mensaje}
            />
          )}
          {panel?.kind === 'movimiento' && (
            <MovimientoForm
              campoId={campoId}
              insumo={data.insumos.find((i) => i.id === panel.insumoId)}
              tipo={panel.tipo}
              lotes={lotes}
              onListo={() => {
                setPanel(null);
                void cargar();
              }}
              onCancelar={() => setPanel(null)}
              mensaje={mensaje}
            />
          )}

          {data.insumos.length === 0 ? (
            <p className="text-sm text-tinta-2" data-testid="stock-vacio">
              {puedeEscribir ? t('vacioEscribe') : t('vacio')}
            </p>
          ) : (
            <ul className="space-y-2" data-testid="stock-lista">
              {data.insumos.map((i) => (
                <li
                  key={i.id}
                  className="rounded border border-linea p-3"
                  data-testid="insumo-item"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">{i.nombre}</p>
                    <p className="text-lg font-semibold" data-testid="insumo-saldo">
                      {num(i.saldo)} {i.unidad}
                    </p>
                  </div>
                  <p className="text-xs text-tinta-2">
                    {t(`categorias.${i.categoria}`)}
                    {i.ultimoMovimiento
                      ? ` · ${t('ultimoMov', { fecha: fmtFecha(i.ultimoMovimiento) })}`
                      : ''}
                  </p>
                  {i.bajo && (
                    <p
                      className="mt-1 text-sm font-medium text-aviso-tinta"
                      data-testid="insumo-bajo"
                    >
                      {t('bajo', { minimo: `${num(i.minimo ?? 0)} ${i.unidad}` })}
                    </p>
                  )}
                  {puedeEscribir && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="min-h-12 rounded border-[1.5px] border-linea-fuerte px-4 text-sm font-semibold"
                        onClick={() =>
                          setPanel({ kind: 'movimiento', insumoId: i.id, tipo: 'entrada' })
                        }
                      >
                        {t('registrarEntrada')}
                      </button>
                      <button
                        type="button"
                        className="min-h-12 rounded border-[1.5px] border-linea-fuerte px-4 text-sm font-semibold"
                        onClick={() =>
                          setPanel({ kind: 'movimiento', insumoId: i.id, tipo: 'salida' })
                        }
                      >
                        {t('registrarSalida')}
                      </button>
                      <button
                        type="button"
                        className="min-h-12 px-3 text-sm underline"
                        onClick={() => setPanel({ kind: 'insumo', editar: i })}
                      >
                        {t('editar')}
                      </button>
                      <button
                        type="button"
                        className="min-h-12 px-3 text-sm text-peligro underline"
                        onClick={() => void borrarIns(i)}
                      >
                        {t('borrar')}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {data.movimientos.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-semibold">{t('movimientos')}</h3>
              <ul className="space-y-1" data-testid="movimientos-lista">
                {data.movimientos.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-linea py-2 text-sm"
                    data-testid="movimiento-item"
                  >
                    <span>
                      <span
                        className={
                          m.tipo === 'entrada' ? 'font-semibold text-cultivo' : 'font-semibold'
                        }
                      >
                        {m.tipo === 'entrada' ? '+' : '−'}
                        {num(m.cantidad)} {m.unidad}
                      </span>{' '}
                      {m.insumoNombre}
                      <span className="block text-xs text-tinta-2">
                        {[fmtFecha(m.fecha), m.loteNombre, m.nota].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {puedeEscribir && (
                      <button
                        type="button"
                        className="min-h-12 px-3 text-sm text-peligro underline"
                        onClick={() => void borrarMov(m.id)}
                      >
                        {t('borrar')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function InsumoForm({
  campoId,
  editar,
  onListo,
  onCancelar,
  mensaje,
}: {
  campoId: string;
  editar?: Insumo;
  onListo: () => void;
  onCancelar: () => void;
  mensaje: (e: unknown) => string;
}) {
  const t = useTranslations('stock');
  const [nombre, setNombre] = useState(editar?.nombre ?? '');
  const [categoria, setCategoria] = useState<StockCategoria>(editar?.categoria ?? 'gasoil');
  const [unidad, setUnidad] = useState(editar?.unidad ?? UNIDAD_SUGERIDA.gasoil);
  const [minimo, setMinimo] = useState(editar?.minimo != null ? String(editar.minimo) : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const parsed = InsumoInput.safeParse({
      nombre,
      categoria,
      unidad,
      minimo: minimo.trim() === '' ? null : aNumero(minimo),
    });
    if (!parsed.success) {
      setError(t('form.invalido'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await guardarInsumo(campoId, editar?.id ?? crypto.randomUUID(), parsed.data);
      onListo();
    } catch (err) {
      setError(mensaje(err));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={enviar}
      className="space-y-3 rounded border border-linea p-3"
      data-testid="insumo-form"
    >
      <h3 className="font-semibold">{editar ? t('form.editarInsumo') : t('form.nuevoInsumo')}</h3>
      <label className="block text-sm">
        {t('form.categoria')}
        <select
          className={inputCls}
          value={categoria}
          onChange={(e) => {
            const c = e.target.value as StockCategoria;
            setCategoria(c);
            if (!editar) setUnidad(UNIDAD_SUGERIDA[c]);
          }}
        >
          {STOCK_CATEGORIAS.map((c) => (
            <option key={c} value={c}>
              {t(`categorias.${c}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        {t('form.nombre')}
        <input
          className={inputCls}
          value={nombre}
          maxLength={80}
          onChange={(e) => setNombre(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          {t('form.unidad')}
          <input
            className={inputCls}
            value={unidad}
            maxLength={20}
            onChange={(e) => setUnidad(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          {t('form.minimo')}
          <input
            className={inputCls}
            inputMode="decimal"
            value={minimo}
            onChange={(e) => setMinimo(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={btnPrimary} disabled={busy}>
          {t('form.guardar')}
        </button>
        <button type="button" className={btnSecondary} onClick={onCancelar}>
          {t('form.cancelar')}
        </button>
      </div>
    </form>
  );
}

function MovimientoForm({
  campoId,
  insumo,
  tipo,
  lotes,
  onListo,
  onCancelar,
  mensaje,
}: {
  campoId: string;
  insumo: Insumo | undefined;
  tipo: StockTipo;
  lotes: LoteOpcion[];
  onListo: () => void;
  onCancelar: () => void;
  mensaje: (e: unknown) => string;
}) {
  const t = useTranslations('stock');
  const [cantidad, setCantidad] = useState('');
  const [fecha, setFecha] = useState(hoyLocal());
  const [loteId, setLoteId] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!insumo) return null;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const parsed = MovimientoInput.safeParse({
      insumoId: insumo?.id,
      tipo,
      cantidad: aNumero(cantidad),
      fecha,
      loteId: loteId || null,
      nota,
    });
    if (!parsed.success) {
      setError(t('form.invalido'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await guardarMovimiento(campoId, crypto.randomUUID(), parsed.data);
      onListo();
    } catch (err) {
      setError(mensaje(err));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={enviar}
      className="space-y-3 rounded border border-linea p-3"
      data-testid="movimiento-form"
    >
      <h3 className="font-semibold">
        {t(tipo === 'entrada' ? 'form.tituloEntrada' : 'form.tituloSalida', {
          nombre: insumo.nombre,
        })}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          {t('form.cantidad', { unidad: insumo.unidad })}
          <input
            className={inputCls}
            inputMode="decimal"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          {t('form.fecha')}
          <input
            type="date"
            className={inputCls}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </label>
      </div>
      {tipo === 'salida' && lotes.length > 0 && (
        <label className="block text-sm">
          {t('form.lote')}
          <select className={inputCls} value={loteId} onChange={(e) => setLoteId(e.target.value)}>
            <option value="">{t('form.sinLote')}</option>
            {lotes.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-sm">
        {t('form.nota')}
        <input
          className={inputCls}
          value={nota}
          maxLength={500}
          onChange={(e) => setNota(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={btnPrimary} disabled={busy}>
          {t('form.guardar')}
        </button>
        <button type="button" className={btnSecondary} onClick={onCancelar}>
          {t('form.cancelar')}
        </button>
      </div>
    </form>
  );
}
