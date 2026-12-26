'use client';

import { OPINION_MENSAJE_MAX, OPINION_TIPOS, type OpinionTipo } from '@campos/shared/opiniones';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { ApiError } from '@/lib/api';
import { enqueueOpinion, flushOpiniones, postOpinion } from '@/lib/offline/opiniones';
import { paths } from '@/lib/routes';

const CARITAS = ['😞', '😕', '😐', '🙂', '😍'] as const;
const VERSION = (process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev').slice(0, 12);

type Estado = 'form' | 'enviada' | 'guardada';

const inputCls = 'min-h-11 w-full rounded border-[1.5px] border-linea-fuerte bg-superficie px-3';

/** Formulario de opinión: carita, tipo, texto opcional y permiso de contacto. Anda con o sin sesión y sin señal. */
export function OpinionForm({ pantalla }: { pantalla?: string }) {
  const t = useTranslations('opiniones');
  const { status } = useAuth();
  const [puntaje, setPuntaje] = useState<number | null>(null);
  const [tipo, setTipo] = useState<OpinionTipo>('otro');
  const [mensaje, setMensaje] = useState('');
  const [contactoOk, setContactoOk] = useState(false);
  const [contacto, setContacto] = useState('');
  const [sitio, setSitio] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [estado, setEstado] = useState<Estado>('form');
  // Un mismo envío conserva su id: si el pedido se repite, el servidor no lo duplica.
  const clientId = useRef<string>(crypto.randomUUID());
  const logueado = status === 'authenticated';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (puntaje === null) {
      setError(t('faltaPuntaje'));
      return;
    }
    setBusy(true);
    setError(null);
    const op = {
      clientId: clientId.current,
      puntaje,
      tipo,
      mensaje: mensaje.trim() || undefined,
      contactoOk,
      contacto: contactoOk && !logueado ? contacto.trim() || undefined : undefined,
      pantalla,
      version: VERSION,
    };
    // Un robot completa el campo trampa: se simula el éxito sin enviar nada.
    if (sitio) {
      setEstado('enviada');
      return;
    }
    try {
      await postOpinion(op);
      setEstado('enviada');
      void flushOpiniones().catch(() => {});
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError(t('muchas'));
      else if (err instanceof ApiError && err.status >= 400 && err.status < 500)
        setError(t('error'));
      else {
        // Sin señal o la API caída: se guarda en el teléfono y se manda sola después.
        try {
          await enqueueOpinion(op);
          setEstado('guardada');
        } catch {
          setError(t('error'));
        }
      }
    } finally {
      setBusy(false);
    }
  };

  if (estado !== 'form') {
    return (
      <div className="flex flex-col gap-3" role="status" data-testid="opinion-gracias">
        <h2 className="font-display text-xl font-extrabold">
          {estado === 'enviada' ? t('gracias.titulo') : t('offline.titulo')}
        </h2>
        <p>{estado === 'enviada' ? t('gracias.texto') : t('offline.texto')}</p>
        <Link
          href={paths.home()}
          className="inline-flex min-h-14 items-center justify-center rounded bg-cultivo px-4 text-lg font-semibold text-white hover:bg-cultivo-oscuro"
        >
          {t('gracias.volver')}
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="flex flex-col gap-5"
      data-testid="opinion-form"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">{t('puntaje.label')}</legend>
        <div className="grid grid-cols-5 gap-2">
          {CARITAS.map((cara, i) => {
            const n = i + 1;
            const activo = puntaje === n;
            return (
              <button
                key={n}
                type="button"
                aria-pressed={activo}
                aria-label={t(`puntaje.${n}` as 'puntaje.1')}
                data-testid={`puntaje-${n}`}
                onClick={() => setPuntaje(n)}
                className={`flex min-h-16 flex-col items-center justify-center rounded border-[1.5px] text-3xl ${
                  activo ? 'border-tinta bg-paja' : 'border-linea-fuerte bg-superficie'
                }`}
              >
                <span aria-hidden="true">{cara}</span>
                <span className="text-xs font-semibold leading-tight">
                  {t(`puntaje.${n}` as 'puntaje.1')}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">{t('tipo.label')}</legend>
        <div className="flex flex-wrap gap-2">
          {OPINION_TIPOS.map((v) => (
            <label
              key={v}
              className={`flex min-h-12 cursor-pointer items-center rounded border-[1.5px] px-4 font-semibold ${
                tipo === v
                  ? 'border-cultivo bg-cultivo text-white'
                  : 'border-linea-fuerte bg-superficie'
              }`}
            >
              <input
                type="radio"
                name="tipo"
                value={v}
                checked={tipo === v}
                onChange={() => setTipo(v)}
                className="sr-only"
              />
              {t(`tipo.${v}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex flex-col gap-1 font-semibold">
        {t('mensaje.label')}
        <textarea
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          maxLength={OPINION_MENSAJE_MAX}
          rows={5}
          placeholder={t('mensaje.placeholder')}
          className={`${inputCls} py-2 font-normal`}
          data-testid="opinion-mensaje"
        />
        <span className="text-sm font-normal text-tinta-2">
          {t('mensaje.restan', { n: OPINION_MENSAJE_MAX - mensaje.length })}
        </span>
      </label>

      <div className="flex flex-col gap-2">
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={contactoOk}
            onChange={(e) => setContactoOk(e.target.checked)}
            className="size-5"
          />
          {t('contacto.ok')}
        </label>
        {contactoOk &&
          (logueado ? (
            <p className="text-sm text-tinta-2">{t('contacto.conSesion')}</p>
          ) : (
            <label className="flex flex-col gap-1 font-semibold">
              {t('contacto.label')}
              <input
                value={contacto}
                onChange={(e) => setContacto(e.target.value)}
                maxLength={120}
                autoComplete="email"
                className={`${inputCls} font-normal`}
              />
            </label>
          ))}
      </div>

      {/* Campo trampa: invisible para personas. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Sitio web
          <input
            tabIndex={-1}
            autoComplete="off"
            value={sitio}
            onChange={(e) => setSitio(e.target.value)}
          />
        </label>
      </div>

      <p className="text-sm text-tinta-2">
        {t.rich('privacidad', {
          link: (c) => (
            <Link href="/privacidad" className="underline">
              {c}
            </Link>
          ),
        })}
      </p>

      {error && (
        <p role="alert" className="font-semibold text-peligro">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="inline-flex min-h-14 items-center justify-center rounded bg-cultivo px-4 text-lg font-semibold text-white hover:bg-cultivo-oscuro disabled:opacity-60"
        data-testid="opinion-enviar"
      >
        {busy ? t('enviando') : t('enviar')}
      </button>
    </form>
  );
}
