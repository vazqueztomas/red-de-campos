'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { type SubmitLluviaInput, submitLluvia } from '@/features/carga/lluvia-submit';
import type { Pluviometro } from '@/features/carga/types';
import { parseNum } from '@/features/carga/util';
import { hoyAr } from '@/features/clima/api';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { leerFicha } from '@/lib/offline/fichas';
import { descartar, enqueueLluvia } from '@/lib/offline/outbox';
import type { CampoResumen, MiCampo } from './types';

const CHIPS = [5, 10, 20, 30];
const CAMPO_KEY = 'lluvia-rapida:campo';
/** Cuánto queda a la vista el aviso con "Deshacer". */
export const DESHACER_MS = 12_000;

interface Guardado {
  /** Lo que se envió. */
  envio: SubmitLluviaInput;
  campoNombre: string;
  /** Sigue en la cola offline (no llegó al servidor). */
  enCola: boolean;
  /** Valor anterior si la carga reemplazó otra (para poder restaurarlo al deshacer). */
  anterior: { id: string; mm: number } | null;
}

interface Duplicada {
  envio: SubmitLluviaInput;
  existente: { id: string; mm: number } | null;
}

function nuevoId() {
  return crypto.randomUUID();
}

/**
 * Carga de lluvia en un toque desde el inicio: un chip de mm guarda directo para HOY, con
 * "Deshacer". Reusa `submitLluvia` y la cola offline (mismo UUID, envío idempotente).
 */
export function LluviaRapida({
  campos,
  resumenes,
  now,
  enfocar,
  onGuardado,
}: {
  campos: MiCampo[];
  resumenes: Record<string, CampoResumen>;
  now: Date;
  /** Enfoca el campo de mm al abrir (atajo de la app instalada). */
  enfocar?: boolean;
  onGuardado?: () => void;
}) {
  const t = useTranslations('home.rapida');
  const tl = useTranslations('lluvias');
  const [campoId, setCampoId] = useState<string>(() => {
    const guardado = typeof localStorage === 'undefined' ? null : localStorage.getItem(CAMPO_KEY);
    return campos.find((c) => c.id === guardado)?.id ?? campos[0]?.id ?? '';
  });
  const [pluviometros, setPluviometros] = useState<Pluviometro[]>([]);
  const [pluviometroId, setPluviometroId] = useState('');
  const [mm, setMm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicada, setDuplicada] = useState<Duplicada | null>(null);
  const [guardado, setGuardado] = useState<Guardado | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const campo = campos.find((c) => c.id === campoId) ?? campos[0];
  const hoy = hoyAr(now);
  const hoyMm = (() => {
    const u = campo ? resumenes[campo.id]?.ultimaLluvia : null;
    return u && u.fecha === hoy ? u.mm : null;
  })();

  useEffect(() => {
    if (enfocar) inputRef.current?.focus();
  }, [enfocar]);

  // Si el campo guardado dejó de estar en la lista, se toma el primero.
  useEffect(() => {
    if (campos.length > 0 && !campos.some((c) => c.id === campoId)) setCampoId(campos[0]?.id ?? '');
  }, [campos, campoId]);

  useEffect(() => {
    if (!campoId) return;
    let alive = true;
    const aplicar = (lista: Pluviometro[]) => {
      if (!alive) return;
      setPluviometros(lista);
      setPluviometroId(lista[0]?.id ?? '');
    };
    api<{ pluviometros: Pluviometro[] }>(`/campos/${campoId}/pluviometros`)
      .then((r) => aplicar(r.pluviometros))
      .catch(async () => {
        // Sin conexión: los pluviómetros salen de la ficha guardada.
        const copia = await leerFicha(campoId);
        const lista = (copia?.data as { pluviometros?: { id: string; name: string }[] } | undefined)
          ?.pluviometros;
        aplicar((lista ?? []).map((p) => ({ id: p.id, name: p.name, campoId, location: null })));
      });
    return () => {
      alive = false;
    };
  }, [campoId]);

  useEffect(() => () => clearTimeout(timer.current), []);

  function mostrar(g: Guardado) {
    clearTimeout(timer.current);
    setGuardado(g);
    setAviso(null);
    timer.current = setTimeout(() => setGuardado(null), DESHACER_MS);
  }

  async function enviar(envio: SubmitLluviaInput, anterior: Guardado['anterior'] = null) {
    if (!campo) return;
    setBusy(true);
    setError(null);
    const res = await submitLluvia(envio);
    setBusy(false);
    if (res.ok) {
      setDuplicada(null);
      setMm('');
      mostrar({ envio, campoNombre: campo.name, enCola: false, anterior });
      onGuardado?.();
      return;
    }
    if (res.kind === 'network') {
      try {
        await enqueueLluvia(envio);
        setDuplicada(null);
        setMm('');
        mostrar({ envio, campoNombre: campo.name, enCola: true, anterior });
        return;
      } catch {
        // IndexedDB no disponible: se informa el error de red.
      }
    }
    if (res.kind === 'duplicada') {
      setDuplicada({ envio, existente: res.existente });
      return;
    }
    setDuplicada(null);
    setError(errorMessage(tl, 'errores', res.error, 'errores.generico'));
  }

  function guardar(valor: number) {
    if (!campo) return;
    void enviar({
      campoId: campo.id,
      lluviaId: nuevoId(),
      fecha: hoy,
      mm: valor,
      pluviometroId: pluviometroId || null,
    });
  }

  function guardarEscrito() {
    const valor = parseNum(mm);
    if (valor === null || Number.isNaN(valor) || valor < 0 || valor > 500) {
      setError(t('mmInvalido'));
      return;
    }
    guardar(valor);
  }

  function reemplazar() {
    if (!duplicada?.existente) return;
    const { envio, existente } = duplicada;
    // El reemplazo reenvía el PUT con el id de la lluvia existente.
    void enviar({ ...envio, lluviaId: existente.id }, existente);
  }

  async function deshacer() {
    if (!guardado) return;
    const { envio, enCola, anterior } = guardado;
    clearTimeout(timer.current);
    setBusy(true);
    try {
      if (enCola) await descartar(envio.lluviaId);
      if (anterior) {
        // Reemplazó otra lluvia: se restaura su valor.
        const r = await submitLluvia({ ...envio, lluviaId: anterior.id, mm: anterior.mm });
        if (!r.ok) throw new Error('restore');
      } else if (!enCola) {
        await api(`/campos/${envio.campoId}/lluvias/${envio.lluviaId}`, { method: 'DELETE' });
      }
      setGuardado(null);
      setAviso(t('deshecho'));
      onGuardado?.();
    } catch {
      setGuardado(null);
      setAviso(t('errorDeshacer'));
    } finally {
      setBusy(false);
    }
  }

  if (!campo) return null;
  const chip =
    'inline-flex min-h-14 min-w-16 flex-1 items-center justify-center rounded border-2 border-lluvia bg-superficie px-3 text-lg font-bold text-lluvia disabled:opacity-60';

  return (
    <section
      data-testid="lluvia-rapida"
      aria-label={t('titulo')}
      className="mt-4 rounded-sm border-[1.5px] border-lluvia bg-superficie p-4"
    >
      <h2 className="text-xl">{t('titulo')}</h2>
      {campos.length > 1 && (
        <label className="mt-2 block text-sm">
          <span className="font-semibold">{t('campo')}</span>
          <select
            data-testid="rapida-campo"
            className="mt-1 block min-h-12 w-full rounded-sm border-[1.5px] border-linea bg-tarjeta px-2"
            value={campo.id}
            onChange={(e) => {
              setCampoId(e.target.value);
              setDuplicada(null);
              setError(null);
              try {
                localStorage.setItem(CAMPO_KEY, e.target.value);
              } catch {
                // sin almacenamiento: no se recuerda el campo.
              }
            }}
          >
            {campos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {campos.length === 1 && <p className="mt-1 text-sm text-tinta-2">{campo.name}</p>}
      {hoyMm !== null && (
        <p data-testid="rapida-ya" className="mt-1 text-sm text-tinta-2">
          {t('yaCargada', { mm: hoyMm })}
        </p>
      )}
      {pluviometros.length > 0 && (
        <label className="mt-2 block text-sm">
          <span className="font-semibold">{t('pluviometro')}</span>
          <select
            data-testid="rapida-pluviometro"
            className="mt-1 block min-h-12 w-full rounded-sm border-[1.5px] border-linea bg-tarjeta px-2"
            value={pluviometroId}
            onChange={(e) => setPluviometroId(e.target.value)}
          >
            <option value="">{t('sinPluviometro')}</option>
            {pluviometros.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {CHIPS.map((n) => (
          <button
            key={n}
            type="button"
            data-testid={`rapida-chip-${n}`}
            className={chip}
            disabled={busy}
            onClick={() => guardar(n)}
          >
            {t('chip', { mm: n })}
          </button>
        ))}
        <button
          type="button"
          data-testid="rapida-cero"
          className={`${chip} border-linea-fuerte text-tinta`}
          disabled={busy}
          onClick={() => guardar(0)}
        >
          {t('sinLluvia')}
        </button>
      </div>
      <form
        className="mt-3 flex gap-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          guardarEscrito();
        }}
      >
        <input
          ref={inputRef}
          aria-label={t('mm')}
          data-testid="rapida-mm"
          inputMode="decimal"
          placeholder="mm"
          className="min-h-14 w-full min-w-0 flex-1 rounded border-2 border-lluvia bg-superficie px-3 text-center font-display text-2xl font-extrabold tabular-nums text-lluvia"
          value={mm}
          onChange={(e) => setMm(e.target.value)}
        />
        <button
          type="submit"
          data-testid="rapida-guardar"
          disabled={busy || mm.trim() === ''}
          className="inline-flex min-h-14 items-center rounded-sm bg-cultivo px-5 text-lg font-bold text-white disabled:opacity-60"
        >
          {busy ? t('guardando') : t('guardar')}
        </button>
      </form>
      {duplicada && (
        <div
          role="alertdialog"
          aria-label={tl('duplicada.titulo')}
          data-testid="rapida-duplicada"
          className="mt-3 space-y-2 rounded-sm border-[1.5px] border-aviso-borde bg-aviso p-3 text-sm text-tinta"
        >
          <p>
            {duplicada.existente
              ? t('reemplazarTexto', { mm: duplicada.existente.mm, nuevo: duplicada.envio.mm })
              : t('reemplazarSinDato', { nuevo: duplicada.envio.mm })}
          </p>
          <div className="flex gap-2">
            {duplicada.existente && (
              <button
                type="button"
                className="min-h-12 rounded-sm bg-cultivo px-4 font-bold text-white"
                disabled={busy}
                onClick={reemplazar}
              >
                {t('reemplazar')}
              </button>
            )}
            <button
              type="button"
              className="min-h-12 rounded-sm border-[1.5px] border-linea-fuerte px-4 font-semibold"
              onClick={() => setDuplicada(null)}
            >
              {t('cancelar')}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-peligro">
          {error}
        </p>
      )}
      {guardado && (
        <div
          role="status"
          data-testid={guardado.enCola ? 'rapida-en-cola' : 'rapida-guardada'}
          className="mt-3 flex items-center justify-between gap-3 rounded-sm bg-aviso p-3 text-sm text-aviso-tinta"
        >
          <span>
            {t(guardado.enCola ? 'enCola' : 'guardada', {
              mm: guardado.envio.mm,
              campo: guardado.campoNombre,
            })}
          </span>
          <button
            type="button"
            data-testid="rapida-deshacer"
            className="min-h-12 shrink-0 font-bold underline"
            disabled={busy}
            onClick={() => void deshacer()}
          >
            {t('deshacer')}
          </button>
        </div>
      )}
      {aviso && (
        <p role="status" data-testid="rapida-aviso" className="mt-3 text-sm text-tinta-2">
          {aviso}
        </p>
      )}
    </section>
  );
}
