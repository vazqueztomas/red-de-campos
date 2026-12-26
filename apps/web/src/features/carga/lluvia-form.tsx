'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { StickyActions } from '@/components/ui/sticky-actions';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { OutboxLista } from '@/features/outbox/outbox-lista';
import { useOutbox } from '@/features/outbox/use-outbox';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { leerFicha } from '@/lib/offline/fichas';
import { enqueueLluvia } from '@/lib/offline/outbox';
import { paths } from '@/lib/routes';
import {
  type LluviaGuardada,
  nuevoLluviaId,
  type SubmitLluviaInput,
  submitLluvia,
} from './lluvia-submit';
import type { Pluviometro } from './types';
import { CargaGate } from './use-campo-carga';
import { hoyISO, isFechaValida, parseNum } from './util';

export function LluviaNueva({ campoId }: { campoId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="datos" testId="lluvia-nueva">
      {() => <LluviaFormulario campoId={campoId} />}
    </CargaGate>
  );
}

function LluviaFormulario({ campoId }: { campoId: string }) {
  const t = useTranslations('lluvias');
  const tOutbox = useTranslations('outbox');
  const [fecha, setFecha] = useState(hoyISO());
  const [mm, setMm] = useState('');
  const [pluviometroId, setPluviometroId] = useState('');
  const [nota, setNota] = useState('');
  const [pluviometros, setPluviometros] = useState<Pluviometro[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardada, setGuardada] = useState<LluviaGuardada | null>(null);
  const [pendiente, setPendiente] = useState<SubmitLluviaInput | null>(null);
  const [duplicada, setDuplicada] = useState<{
    existente: LluviaGuardada | null;
    envio: SubmitLluviaInput;
  } | null>(null);
  // El id se genera una vez por lluvia: reintentar el mismo envío no la duplica.
  const lluviaId = useRef(nuevoLluviaId());
  const enCola = useOutbox(campoId);
  // `useOutbox` arranca vacío: hasta que no vio el item encolado no se puede decir que se envió.
  const [colaLeida, setColaLeida] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ pluviometros: Pluviometro[] }>(`/campos/${campoId}/pluviometros`)
      .then((r) => alive && setPluviometros(r.pluviometros))
      .catch(async () => {
        // Sin conexión: los pluviómetros salen de la ficha guardada.
        const copia = await leerFicha(campoId);
        const lista = (copia?.data as { pluviometros?: { id: string; name: string }[] } | undefined)
          ?.pluviometros;
        if (alive && lista) {
          setPluviometros(lista.map((p) => ({ id: p.id, name: p.name, campoId, location: null })));
        }
      });
    return () => {
      alive = false;
    };
  }, [campoId]);

  useEffect(() => {
    if (pendiente && enCola.some((i) => i.id === pendiente.lluviaId)) setColaLeida(true);
  }, [pendiente, enCola]);

  async function enviar(envio: SubmitLluviaInput) {
    setBusy(true);
    setError(null);
    const res = await submitLluvia(envio);
    setBusy(false);
    if (res.ok) {
      setDuplicada(null);
      setGuardada(res.lluvia);
      return;
    }
    if (res.kind === 'network') {
      // Sin conexión: se encola con el mismo UUID y se muestra como pendiente de envío.
      try {
        await enqueueLluvia(envio);
        setDuplicada(null);
        setPendiente(envio);
        return;
      } catch {
        // IndexedDB no disponible: se informa el error de red como antes.
      }
    }
    if (res.kind === 'duplicada') {
      setDuplicada({ existente: res.existente, envio });
      return;
    }
    setDuplicada(null);
    setError(errorMessage(t, 'errores', res.error, 'errores.generico'));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const valor = parseNum(mm);
    if (valor === null || Number.isNaN(valor) || valor < 0 || valor > 500) {
      setError(t('errores.mmInvalido'));
      return;
    }
    if (!isFechaValida(fecha)) {
      setError(t('errores.fechaInvalida'));
      return;
    }
    void enviar({
      campoId,
      lluviaId: lluviaId.current,
      fecha,
      mm: valor,
      pluviometroId: pluviometroId || null,
      nota: nota.trim() || null,
    });
  }

  function reemplazar() {
    if (!duplicada?.existente) return;
    // El reemplazo reenvía el PUT con el id de la lluvia existente.
    void enviar({ ...duplicada.envio, lluviaId: duplicada.existente.id });
  }

  function cargarOtra() {
    lluviaId.current = nuevoLluviaId();
    setGuardada(null);
    setPendiente(null);
    setColaLeida(false);
    setMm('');
    setNota('');
  }

  if (pendiente) {
    // Mientras siga en la cola está pendiente; cuando se envió, ya no figura y se avisa.
    const sigueEnCola = enCola.some((i) => i.id === pendiente.lluviaId);
    return (
      <section className="space-y-3" data-testid="lluvia-pendiente">
        <h1 className="text-2xl leading-tight">{t('nueva.titulo')}</h1>
        <p role="status" data-testid={sigueEnCola ? 'lluvia-en-cola' : 'lluvia-enviada'}>
          {sigueEnCola || !colaLeida ? tOutbox('guardadaOffline') : tOutbox('enviadaDespues')}{' '}
          {pendiente.mm} mm · {pendiente.fecha}
        </p>
        <OutboxLista campoId={campoId} />
        <div className="flex gap-3">
          <button type="button" className={btnPrimary} onClick={cargarOtra}>
            {t('nueva.cargarOtra')}
          </button>
          <Link href={paths.campoCompleta(campoId)} className={btnSecondary}>
            {t('nueva.volver')}
          </Link>
        </div>
      </section>
    );
  }

  if (guardada) {
    return (
      <section className="space-y-3" data-testid="lluvia-guardada">
        <h1 className="text-2xl leading-tight">{t('nueva.titulo')}</h1>
        <p role="status">
          {t('nueva.guardada')} {guardada.mm} mm · {guardada.fecha}
        </p>
        <div className="flex gap-3">
          <button type="button" className={btnPrimary} onClick={cargarOtra}>
            {t('nueva.cargarOtra')}
          </button>
          <Link href={paths.campoCompleta(campoId)} className={btnSecondary}>
            {t('nueva.volver')}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-md space-y-4 pb-28" noValidate>
      <h1 className="text-2xl leading-tight">{t('nueva.titulo')}</h1>
      <OutboxLista campoId={campoId} />
      <label className="block">
        <span className="text-sm font-semibold">{t('nueva.mm')}</span>
        <input
          className="mt-1 block h-18 w-full rounded border-2 border-lluvia bg-superficie px-3 text-center font-display text-4xl font-extrabold tabular-nums text-lluvia"
          inputMode="decimal"
          value={mm}
          onChange={(e) => setMm(e.target.value)}
        />
        <span className="text-sm text-tinta-2">{t('nueva.mmAyuda')}</span>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('nueva.fecha')}</span>
        <input
          type="date"
          className={inputCls}
          value={fecha}
          max={hoyISO()}
          onChange={(e) => setFecha(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('nueva.pluviometro')}</span>
        <select
          className={inputCls}
          value={pluviometroId}
          onChange={(e) => setPluviometroId(e.target.value)}
        >
          <option value="">{t('nueva.sinPluviometro')}</option>
          {pluviometros.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('nueva.nota')}</span>
        <input
          className={inputCls}
          value={nota}
          maxLength={500}
          onChange={(e) => setNota(e.target.value)}
        />
      </label>

      {duplicada && (
        <section
          role="alertdialog"
          aria-label={t('duplicada.titulo')}
          className="space-y-2 rounded border-[1.5px] border-aviso-borde bg-aviso p-3 text-tinta"
        >
          <h2 className="font-semibold">{t('duplicada.titulo')}</h2>
          <p>
            {duplicada.existente
              ? t('duplicada.cuerpo', { mm: duplicada.existente.mm, nuevo: duplicada.envio.mm })
              : t('duplicada.cuerpoSinDato', { nuevo: duplicada.envio.mm })}
          </p>
          <div className="flex gap-3">
            {duplicada.existente && (
              <button type="button" className={btnPrimary} disabled={busy} onClick={reemplazar}>
                {t('duplicada.reemplazar')}
              </button>
            )}
            <button type="button" className={btnSecondary} onClick={() => setDuplicada(null)}>
              {t('duplicada.cancelar')}
            </button>
          </div>
        </section>
      )}

      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <StickyActions>
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy ? t('nueva.guardando') : t('nueva.guardar')}
        </button>
      </StickyActions>
      <div>
        <Link
          href={paths.pluviometros(campoId)}
          className="inline-flex min-h-11 items-center text-cultivo underline"
        >
          {t('nueva.gestionarPluviometros')}
        </Link>
      </div>
    </form>
  );
}
