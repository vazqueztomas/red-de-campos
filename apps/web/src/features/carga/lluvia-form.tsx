'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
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
  const [fecha, setFecha] = useState(hoyISO());
  const [mm, setMm] = useState('');
  const [pluviometroId, setPluviometroId] = useState('');
  const [nota, setNota] = useState('');
  const [pluviometros, setPluviometros] = useState<Pluviometro[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardada, setGuardada] = useState<LluviaGuardada | null>(null);
  const [duplicada, setDuplicada] = useState<{
    existente: LluviaGuardada | null;
    envio: SubmitLluviaInput;
  } | null>(null);
  // El id se genera una vez por lluvia: reintentar el mismo envío no la duplica.
  const lluviaId = useRef(nuevoLluviaId());

  useEffect(() => {
    let alive = true;
    api<{ pluviometros: Pluviometro[] }>(`/campos/${campoId}/pluviometros`)
      .then((r) => alive && setPluviometros(r.pluviometros))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [campoId]);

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
    setMm('');
    setNota('');
  }

  if (guardada) {
    return (
      <section className="space-y-3" data-testid="lluvia-guardada">
        <h1 className="text-xl font-semibold">{t('nueva.titulo')}</h1>
        <p role="status">
          {t('nueva.guardada')} {guardada.mm} mm · {guardada.fecha}
        </p>
        <div className="flex gap-3">
          <button type="button" className={btnPrimary} onClick={cargarOtra}>
            {t('nueva.cargarOtra')}
          </button>
          <Link href={paths.campo(campoId)} className={btnSecondary}>
            {t('nueva.volver')}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <h1 className="text-xl font-semibold">{t('nueva.titulo')}</h1>
      <label className="block">
        <span>{t('nueva.fecha')}</span>
        <input
          type="date"
          className={inputCls}
          value={fecha}
          max={hoyISO()}
          onChange={(e) => setFecha(e.target.value)}
        />
      </label>
      <label className="block">
        <span>{t('nueva.mm')}</span>
        <input
          className={inputCls}
          inputMode="decimal"
          value={mm}
          onChange={(e) => setMm(e.target.value)}
        />
        <span className="text-sm opacity-70">{t('nueva.mmAyuda')}</span>
      </label>
      <label className="block">
        <span>{t('nueva.pluviometro')}</span>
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
        <span>{t('nueva.nota')}</span>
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
          className="space-y-2 rounded border border-amber-500 p-3"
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
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy ? t('nueva.guardando') : t('nueva.guardar')}
        </button>
        <Link href={paths.pluviometros(campoId)} className="underline">
          {t('nueva.gestionarPluviometros')}
        </Link>
      </div>
    </form>
  );
}
