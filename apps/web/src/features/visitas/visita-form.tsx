'use client';

import { MAX_VISITA_FOTOS } from '@campos/shared/visitas';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { compressImage } from '@/features/carga/image-compress';
import type { LoteLite } from '@/features/carga/types';
import { CargaGate } from '@/features/carga/use-campo-carga';
import { flushTodo } from '@/features/outbox/flush-all';
import { api } from '@/lib/api';
import { leerFicha } from '@/lib/offline/fichas';
import { enqueueVisita, listVisitasPendientes } from '@/lib/offline/visitas';
import { paths } from '@/lib/routes';
import { useUbicacion } from './use-ubicacion';

/** Cualquiera con acceso vigente (también el muestreador, rol lector) puede registrar visitas. */
export function VisitaNueva({ campoId }: { campoId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="novedad" testId="visita-nueva">
      {(campo) => <VisitaFormulario campoId={campoId} campoNombre={campo.name} />}
    </CargaGate>
  );
}

interface Foto {
  id: number;
  blob: Blob;
  preview: string;
}
let fotoSeq = 0;

/** Lotes del campo: de la API y, sin conexión, de la última ficha abierta con red. */
async function cargarLotes(campoId: string): Promise<LoteLite[]> {
  try {
    return (await api<{ lotes: LoteLite[] }>(`/campos/${campoId}/lotes`)).lotes;
  } catch {
    const copia = await leerFicha(campoId);
    const lotes = (copia?.data as { lotes?: LoteLite[] } | undefined)?.lotes ?? [];
    return lotes.map((l) => ({ id: l.id, name: l.name }));
  }
}

function VisitaFormulario({ campoId, campoNombre }: { campoId: string; campoNombre: string }) {
  const t = useTranslations('visitas');
  const [nota, setNota] = useState('');
  const [loteId, setLoteId] = useState('');
  const [lotes, setLotes] = useState<LoteLite[]>([]);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [usarUbicacion, setUsarUbicacion] = useState(true);
  const [comprimiendo, setComprimiendo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<null | 'enviada' | 'pendiente'>(null);
  // La hora de la visita es la de abrir la pantalla, no la del envío (puede ser horas después).
  const [visitadaAt, setVisitadaAt] = useState(() => new Date().toISOString());
  const [visitaId, setVisitaId] = useState(() => crypto.randomUUID());
  const ubicacion = useUbicacion();
  const fotosRef = useRef(fotos);
  fotosRef.current = fotos;

  useEffect(() => {
    let alive = true;
    cargarLotes(campoId).then((l) => alive && setLotes(l));
    return () => {
      alive = false;
    };
  }, [campoId]);

  useEffect(
    () => () => {
      for (const f of fotosRef.current) URL.revokeObjectURL(f.preview);
    },
    [],
  );

  async function onFiles(ev: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(ev.target.files ?? []);
    ev.target.value = '';
    if (files.length === 0) return;
    setError(null);
    const libres = MAX_VISITA_FOTOS - fotos.length;
    if (files.length > libres) {
      setError(t('form.errores.demasiadasFotos', { max: MAX_VISITA_FOTOS }));
    }
    const elegidas = files.slice(0, Math.max(0, libres));
    if (elegidas.length === 0) return;
    setComprimiendo(true);
    try {
      const nuevas: Foto[] = [];
      for (const file of elegidas) {
        const blob = await compressImage(file);
        nuevas.push({ id: ++fotoSeq, blob, preview: URL.createObjectURL(blob) });
      }
      setFotos((cur) => [...cur, ...nuevas]);
    } catch {
      setError(t('form.errores.fotoInvalida'));
    } finally {
      setComprimiendo(false);
    }
  }

  function quitar(id: number) {
    setFotos((cur) => {
      const f = cur.find((x) => x.id === id);
      if (f) URL.revokeObjectURL(f.preview);
      return cur.filter((x) => x.id !== id);
    });
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!nota.trim() && fotos.length === 0) return setError(t('form.vacia'));
    setBusy(true);
    try {
      // Siempre se guarda primero en el celular: así no se pierde nada si se corta la señal.
      await enqueueVisita({
        id: visitaId,
        campoId,
        loteId: loteId || null,
        visitadaAt,
        nota: nota.trim(),
        ubicacion:
          usarUbicacion && ubicacion.status === 'ok'
            ? { lat: ubicacion.lat, lng: ubicacion.lng }
            : null,
        precisionM: usarUbicacion && ubicacion.status === 'ok' ? ubicacion.precisionM : null,
        fotos: fotos.map((f) => f.blob),
      });
      await flushTodo();
      const quedan = (await listVisitasPendientes(campoId)).some((v) => v.id === visitaId);
      setResultado(quedan ? 'pendiente' : 'enviada');
    } catch {
      setError(t('form.errores.generico'));
    } finally {
      setBusy(false);
    }
  }

  function otra() {
    for (const f of fotos) URL.revokeObjectURL(f.preview);
    setFotos([]);
    setNota('');
    setLoteId('');
    setResultado(null);
    setVisitadaAt(new Date().toISOString());
    setVisitaId(crypto.randomUUID());
  }

  if (resultado) {
    return (
      <section className="space-y-3" data-testid={`visita-${resultado}`}>
        <h1 className="text-2xl leading-tight">{t('titulo')}</h1>
        <p role="status">{t(`listo.${resultado}`)}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={btnPrimary} onClick={otra}>
            {t('listo.otra')}
          </button>
          <Link href={paths.visitas()} className={btnSecondary}>
            {t('listo.ver')}
          </Link>
          <Link href={paths.campoCompleta(campoId)} className={btnSecondary}>
            {t('listo.volver')}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-2xl leading-tight">{t('titulo')}</h1>
        <p className="text-sm text-tinta-2">{t('form.campo', { nombre: campoNombre })}</p>
      </div>

      {lotes.length > 0 && (
        <label className="block">
          <span className="text-sm font-semibold">{t('form.lote')}</span>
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

      <label className="block">
        <span className="text-sm font-semibold">{t('form.nota')}</span>
        <textarea
          className={inputCls}
          rows={5}
          maxLength={4000}
          value={nota}
          placeholder={t('form.notaAyuda')}
          onChange={(e) => setNota(e.target.value)}
        />
      </label>

      <div className="space-y-2">
        <label className="block">
          <span className="text-sm font-semibold">
            {t('form.fotos', { max: MAX_VISITA_FOTOS })}
          </span>
          <input
            type="file"
            accept="image/*"
            multiple
            className="mt-1 block w-full rounded border-[1.5px] border-linea-fuerte bg-superficie p-2 file:mr-3 file:min-h-14 file:rounded file:border-0 file:bg-cultivo file:px-4 file:font-semibold file:text-white"
            disabled={fotos.length >= MAX_VISITA_FOTOS || comprimiendo}
            onChange={onFiles}
            aria-label={t('form.agregarFotos')}
          />
        </label>
        {comprimiendo && <p role="status">{t('form.comprimiendo')}</p>}
        {fotos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {fotos.map((f, i) => (
              <li key={f.id} className="relative">
                {/* biome-ignore lint/performance/noImgElement: vista previa local (blob:) */}
                <img src={f.preview} alt="" className="aspect-square w-full rounded object-cover" />
                <button
                  type="button"
                  className="absolute right-1 top-1 flex size-14 items-center justify-center rounded bg-superficie/90 text-2xl"
                  aria-label={t('form.quitarFoto', { n: i + 1 })}
                  onClick={() => quitar(f.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1 rounded border-[1.5px] bg-superficie p-3" data-testid="ubicacion">
        {ubicacion.status === 'ok' ? (
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-5"
              checked={usarUbicacion}
              onChange={(e) => setUsarUbicacion(e.target.checked)}
            />
            <span className="text-sm">
              <span className="font-semibold">{t('form.ubicacion.usar')}</span>
              <br />
              {t('form.ubicacion.ok', { m: ubicacion.precisionM })}
            </span>
          </label>
        ) : (
          <p role="status" className="text-sm">
            {t(`form.ubicacion.${ubicacion.status}`)}
          </p>
        )}
        <p className="text-xs text-tinta-2">{t('form.ubicacion.aviso')}</p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <button type="submit" className={btnPrimary} disabled={busy || comprimiendo}>
        {busy ? t('form.guardando') : t('form.guardar')}
      </button>
    </form>
  );
}
