'use client';

import { MAX_NOVEDAD_FOTOS } from '@campos/shared/novedades';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { StickyActions } from '@/components/ui/sticky-actions';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { compressImage } from './image-compress';
import type { LoteLite } from './types';
import { uploadFile } from './uploads';
import { CargaGate } from './use-campo-carga';
import { hoyISO, isFechaValida } from './util';

/** El lector también puede cargar novedades. */
export function NovedadNueva({ campoId }: { campoId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="novedad" testId="novedad-nueva">
      {(_campo, rol) => <NovedadFormulario campoId={campoId} puedeVerLotes={rol !== 'lector'} />}
    </CargaGate>
  );
}

interface Foto {
  id: number;
  blob: Blob;
  preview: string;
  /** Clave ya subida (si el envío falló después, no se vuelve a subir). */
  key?: string;
}

let fotoSeq = 0;

function NovedadFormulario({
  campoId,
  puedeVerLotes,
}: {
  campoId: string;
  puedeVerLotes: boolean;
}) {
  const t = useTranslations('novedades');
  const tc = useTranslations('carga.comun');
  const [fecha, setFecha] = useState(hoyISO());
  const [texto, setTexto] = useState('');
  const [loteId, setLoteId] = useState('');
  const [lotes, setLotes] = useState<LoteLite[]>([]);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [comprimiendo, setComprimiendo] = useState(false);
  const [progreso, setProgreso] = useState<{ actual: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardada, setGuardada] = useState(false);
  const fotosRef = useRef(fotos);
  fotosRef.current = fotos;

  useEffect(() => {
    if (!puedeVerLotes) return;
    let alive = true;
    api<{ lotes: LoteLite[] }>(`/campos/${campoId}/lotes`)
      .then((r) => alive && setLotes(r.lotes))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [campoId, puedeVerLotes]);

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
    const libres = MAX_NOVEDAD_FOTOS - fotos.length;
    if (files.length > libres) setError(t('errores.demasiadasFotos', { max: MAX_NOVEDAD_FOTOS }));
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
      setError(t('errores.fotoInvalida'));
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
    if (!texto.trim()) return setError(t('errores.textoVacio'));
    if (!isFechaValida(fecha)) return setError(t('errores.fechaInvalida'));
    setBusy(true);
    try {
      const keys: string[] = [];
      const lista = [...fotos];
      for (let i = 0; i < lista.length; i++) {
        const foto = lista[i]!;
        if (!foto.key) {
          setProgreso({ actual: i + 1, total: lista.length });
          foto.key = await uploadFile({
            campoId,
            kind: 'novedad_foto',
            file: foto.blob,
            contentType: 'image/jpeg',
          });
          setFotos((cur) => cur.map((f) => (f.id === foto.id ? { ...f, key: foto.key } : f)));
        }
        keys.push(foto.key);
      }
      setProgreso(null);
      await api(`/campos/${campoId}/novedades`, {
        method: 'POST',
        body: { fecha, texto: texto.trim(), loteId: loteId || null, fotoKeys: keys },
      });
      setGuardada(true);
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setBusy(false);
      setProgreso(null);
    }
  }

  function reset() {
    for (const f of fotos) URL.revokeObjectURL(f.preview);
    setFotos([]);
    setTexto('');
    setLoteId('');
    setGuardada(false);
  }

  if (guardada) {
    return (
      <section className="space-y-3" data-testid="novedad-guardada">
        <h1 className="text-2xl leading-tight">{t('nueva.titulo')}</h1>
        <p role="status">{t('nueva.guardada')}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={btnPrimary} onClick={reset}>
            {t('nueva.cargarOtra')}
          </button>
          <Link href={paths.campoCompleta(campoId)} className={btnSecondary}>
            {tc('volver')}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 pb-28" noValidate>
      <h1 className="text-2xl leading-tight">{t('nueva.titulo')}</h1>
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
        <span className="text-sm font-semibold">{t('nueva.texto')}</span>
        <textarea
          className={inputCls}
          rows={5}
          maxLength={4000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      {lotes.length > 1 && (
        <label className="block">
          <span className="text-sm font-semibold">{t('nueva.lote')}</span>
          <select className={inputCls} value={loteId} onChange={(e) => setLoteId(e.target.value)}>
            <option value="">{t('nueva.sinLote')}</option>
            {lotes.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="space-y-2">
        <label className="block">
          <span className="text-sm font-semibold">
            {t('nueva.fotos', { max: MAX_NOVEDAD_FOTOS })}
          </span>
          <input
            type="file"
            accept="image/*"
            multiple
            className="mt-1 block w-full rounded border-[1.5px] border-linea-fuerte bg-superficie p-2 file:mr-3 file:min-h-14 file:rounded file:border-0 file:bg-cultivo file:px-4 file:font-semibold file:text-white"
            disabled={fotos.length >= MAX_NOVEDAD_FOTOS || comprimiendo}
            onChange={onFiles}
            aria-label={t('nueva.agregarFotos')}
          />
        </label>
        {comprimiendo && <p role="status">{t('nueva.comprimiendo')}</p>}
        {fotos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {fotos.map((f, i) => (
              <li key={f.id} className="relative">
                {/* biome-ignore lint/performance/noImgElement: vista previa local (blob:) */}
                <img src={f.preview} alt="" className="aspect-square w-full rounded object-cover" />
                <button
                  type="button"
                  className="absolute right-1 top-1 flex size-14 items-center justify-center rounded bg-superficie/90 text-2xl"
                  aria-label={t('nueva.quitarFoto', { n: i + 1 })}
                  onClick={() => quitar(f.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {progreso && (
        <p role="status">
          {t('nueva.subiendo', { actual: progreso.actual, total: progreso.total })}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <StickyActions>
        <button type="submit" className={btnPrimary} disabled={busy || comprimiendo}>
          {busy ? t('nueva.guardando') : t('nueva.guardar')}
        </button>
      </StickyActions>
    </form>
  );
}
