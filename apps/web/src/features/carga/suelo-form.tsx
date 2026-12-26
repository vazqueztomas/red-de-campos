'use client';

import { type AnalisisInput, SUELO_RANGOS } from '@campos/shared/suelo';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { StickyActions } from '@/components/ui/sticky-actions';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import type { LoteLite } from './types';
import { PDF_MAX_BYTES, uploadFile } from './uploads';
import { CargaGate } from './use-campo-carga';
import { hoyISO, isFechaValida, parseNum } from './util';

export function SueloNuevo({ campoId }: { campoId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="datos" testId="suelo-nuevo">
      {() => <SueloFormulario campoId={campoId} />}
    </CargaGate>
  );
}

interface OtroRow {
  key: number;
  nombre: string;
  valor: string;
  unidad: string;
}

function SueloFormulario({ campoId }: { campoId: string }) {
  const t = useTranslations('suelo');
  const tc = useTranslations('carga.comun');
  const [lotes, setLotes] = useState<LoteLite[] | null>(null);
  const [loteId, setLoteId] = useState('');
  const [fecha, setFecha] = useState(hoyISO());
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [laboratorio, setLaboratorio] = useState('');
  const [ph, setPh] = useState('');
  const [mo, setMo] = useState('');
  const [p, setP] = useState('');
  const [n, setN] = useState('');
  const [otros, setOtros] = useState<OtroRow[]>([]);
  const [pdf, setPdf] = useState<File | null>(null);
  const [busy, setBusy] = useState<'pdf' | 'guardando' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ lotes: LoteLite[] }>(`/campos/${campoId}/lotes`)
      .then((r) => {
        if (!alive) return;
        setLotes(r.lotes);
        if (r.lotes.length === 1) setLoteId(r.lotes[0]!.id);
      })
      .catch((e) => {
        if (!alive) return;
        setLotes([]);
        setError(errorMessage(t, 'errores', e, 'errores.generico'));
      });
    return () => {
      alive = false;
    };
  }, [campoId, t]);

  function onPdf(file: File | null) {
    setError(null);
    if (file && file.type !== 'application/pdf') {
      setPdf(null);
      return setError(t('errores.pdfTipo'));
    }
    if (file && file.size > PDF_MAX_BYTES) {
      setPdf(null);
      return setError(t('errores.pdfPeso'));
    }
    setPdf(file);
  }

  /** Valida un número opcional con rango; devuelve `undefined` si hay error (ya mostrado). */
  function rango(raw: string, campo: string, min: number, max: number): number | null | undefined {
    const v = parseNum(raw);
    if (v === null) return null;
    if (Number.isNaN(v)) {
      setError(t('errores.numeroInvalido', { campo }));
      return undefined;
    }
    if (v < min || v > max) {
      setError(t('errores.rango', { campo, min, max }));
      return undefined;
    }
    return v;
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!loteId) return setError(t('errores.loteRequerido'));
    if (!isFechaValida(fecha)) return setError(t('errores.fechaInvalida'));

    const vPh = rango(ph, t('nuevo.ph'), SUELO_RANGOS.ph.min, SUELO_RANGOS.ph.max);
    if (vPh === undefined) return;
    const vMo = rango(mo, t('nuevo.mo'), SUELO_RANGOS.moPct.min, SUELO_RANGOS.moPct.max);
    if (vMo === undefined) return;
    const vP = rango(p, t('nuevo.p'), SUELO_RANGOS.pPpm.min, SUELO_RANGOS.pPpm.max);
    if (vP === undefined) return;
    const vN = rango(n, t('nuevo.n'), 0, 10000);
    if (vN === undefined) return;
    const vDesde = rango(desde, t('nuevo.profundidadDesde'), 0, 1000);
    if (vDesde === undefined) return;
    const vHasta = rango(hasta, t('nuevo.profundidadHasta'), 0, 1000);
    if (vHasta === undefined) return;
    if (vDesde !== null && vHasta !== null && vDesde >= vHasta) {
      return setError(t('errores.profundidad'));
    }

    const otrosOut: Record<string, { valor: number; unidad: string }> = {};
    for (const row of otros) {
      const vacio = !row.nombre.trim() && !row.valor.trim() && !row.unidad.trim();
      if (vacio) continue;
      const valor = parseNum(row.valor);
      if (!row.nombre.trim() || !row.unidad.trim() || valor === null || Number.isNaN(valor)) {
        return setError(t('errores.otroIncompleto'));
      }
      otrosOut[row.nombre.trim()] = { valor, unidad: row.unidad.trim() };
    }

    try {
      let pdfKey: string | null = null;
      if (pdf) {
        setBusy('pdf');
        pdfKey = await uploadFile({ campoId, kind: 'analisis_pdf', file: pdf });
      }
      setBusy('guardando');
      const body: AnalisisInput = {
        loteId,
        fecha,
        profundidadDesdeCm: vDesde,
        profundidadHastaCm: vHasta,
        laboratorio: laboratorio.trim() || null,
        ph: vPh,
        moPct: vMo,
        pPpm: vP,
        nNitratosPpm: vN,
        otros: otrosOut,
        pdfKey,
      };
      await api(`/campos/${campoId}/analisis-suelo`, { method: 'POST', body });
      setGuardado(true);
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setGuardado(false);
    setDesde('');
    setHasta('');
    setLaboratorio('');
    setPh('');
    setMo('');
    setP('');
    setN('');
    setOtros([]);
    setPdf(null);
  }

  if (guardado) {
    return (
      <section className="space-y-3" data-testid="suelo-guardado">
        <h1 className="text-2xl leading-tight">{t('nuevo.titulo')}</h1>
        <p role="status">{t('nuevo.guardado')}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={btnPrimary} onClick={reset}>
            {t('nuevo.cargarOtro')}
          </button>
          <Link href={paths.campoCompleta(campoId)} className={btnSecondary}>
            {tc('volver')}
          </Link>
        </div>
      </section>
    );
  }

  if (lotes === null) {
    return (
      <p role="status" className="p-2">
        {t('nuevo.cargando')}
      </p>
    );
  }

  const num = (label: string, value: string, set: (v: string) => void) => (
    <label className="block">
      <span>{label}</span>
      <input
        className={inputCls}
        inputMode="decimal"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );

  return (
    <form onSubmit={onSubmit} className="space-y-4 pb-28" noValidate>
      <h1 className="text-2xl leading-tight">{t('nuevo.titulo')}</h1>
      <label className="block">
        <span className="text-sm font-semibold">{t('nuevo.lote')}</span>
        <select className={inputCls} value={loteId} onChange={(e) => setLoteId(e.target.value)}>
          <option value="">{t('nuevo.elegirLote')}</option>
          {lotes.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('nuevo.fecha')}</span>
        <input
          type="date"
          className={inputCls}
          value={fecha}
          max={hoyISO()}
          onChange={(e) => setFecha(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {num(t('nuevo.profundidadDesde'), desde, setDesde)}
        {num(t('nuevo.profundidadHasta'), hasta, setHasta)}
      </div>
      <label className="block">
        <span className="text-sm font-semibold">{t('nuevo.laboratorio')}</span>
        <input
          className={inputCls}
          value={laboratorio}
          maxLength={120}
          onChange={(e) => setLaboratorio(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {num(t('nuevo.ph'), ph, setPh)}
        {num(t('nuevo.mo'), mo, setMo)}
        {num(t('nuevo.p'), p, setP)}
        {num(t('nuevo.n'), n, setN)}
      </div>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t('nuevo.otros')}</legend>
        {otros.map((row, i) => (
          <div key={row.key} className="grid grid-cols-[1fr_5rem_5rem_auto] items-end gap-2">
            <label className="block">
              <span className="text-sm">{t('nuevo.otrosNombre')}</span>
              <input
                className={inputCls}
                value={row.nombre}
                onChange={(e) =>
                  setOtros(
                    otros.map((r) => (r.key === row.key ? { ...r, nombre: e.target.value } : r)),
                  )
                }
              />
            </label>
            <label className="block">
              <span className="text-sm">{t('nuevo.otrosValor')}</span>
              <input
                className={inputCls}
                inputMode="decimal"
                value={row.valor}
                onChange={(e) =>
                  setOtros(
                    otros.map((r) => (r.key === row.key ? { ...r, valor: e.target.value } : r)),
                  )
                }
              />
            </label>
            <label className="block">
              <span className="text-sm">{t('nuevo.otrosUnidad')}</span>
              <input
                className={inputCls}
                value={row.unidad}
                maxLength={20}
                onChange={(e) =>
                  setOtros(
                    otros.map((r) => (r.key === row.key ? { ...r, unidad: e.target.value } : r)),
                  )
                }
              />
            </label>
            <button
              type="button"
              className="pb-2 underline"
              aria-label={t('nuevo.quitarOtro', { n: i + 1 })}
              onClick={() => setOtros(otros.filter((r) => r.key !== row.key))}
            >
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          className="underline"
          onClick={() =>
            setOtros([
              ...otros,
              { key: Date.now() + otros.length, nombre: '', valor: '', unidad: '' },
            ])
          }
        >
          {t('nuevo.agregarOtro')}
        </button>
      </fieldset>

      <label className="block">
        <span className="text-sm font-semibold">{t('nuevo.pdf')}</span>
        <input
          type="file"
          accept="application/pdf"
          className="mt-1 block w-full rounded border-[1.5px] border-linea-fuerte bg-superficie p-2 file:mr-3 file:min-h-14 file:rounded file:border-0 file:bg-cultivo file:px-4 file:font-semibold file:text-white"
          onChange={(e) => onPdf(e.target.files?.[0] ?? null)}
        />
        <span className="text-sm text-tinta-2">{t('nuevo.pdfAyuda')}</span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <StickyActions>
        <button type="submit" className={btnPrimary} disabled={busy !== null}>
          {busy === 'pdf'
            ? t('nuevo.subiendoPdf')
            : busy === 'guardando'
              ? t('nuevo.guardando')
              : t('nuevo.guardar')}
        </button>
      </StickyActions>
    </form>
  );
}
