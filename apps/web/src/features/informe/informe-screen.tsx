'use client';

import { INFORME_SECCIONES, type InformeSeccion } from '@campos/shared/informes';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { btnPrimary, inputCls } from '@/features/campo-form/ui';
import { useCampoCarga } from '@/features/carga/use-campo-carga';
import { API_BASE } from '@/lib/config';
import { paths } from '@/lib/routes';
import { ResumenSemanal } from './resumen-semanal';

type Periodo = 'actual' | 'anterior' | 'rango';
type Formato = 'pdf' | 'csv';

export function informeQuery(o: {
  formato: Formato;
  secciones: InformeSeccion[];
  periodo: Periodo;
  desde: string;
  hasta: string;
}): string {
  const q = new URLSearchParams({ formato: o.formato, secciones: o.secciones.join(',') });
  if (o.periodo === 'rango') {
    q.set('desde', o.desde);
    q.set('hasta', o.hasta);
  } else q.set('campana', o.periodo);
  return q.toString();
}

function nombreArchivo(res: Response, fallback: string): string {
  const m = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '');
  return m?.[1] ?? fallback;
}

export function InformeScreen({ campoId }: { campoId: string }) {
  const t = useTranslations('informe');
  const state = useCampoCarga(campoId);
  const [secciones, setSecciones] = useState<InformeSeccion[]>([...INFORME_SECCIONES]);
  const [periodo, setPeriodo] = useState<Periodo>('actual');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [formato, setFormato] = useState<Formato>('pdf');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  if (state.status === 'loading') {
    return (
      <p role="status" className="p-6">
        {t('cargando')}
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <p role="alert" className="p-6 text-peligro">
        {t('errorCarga')}
      </p>
    );
  }
  const { campo, rol } = state;
  if (rol !== 'responsable') {
    return (
      <main className="space-y-3 p-6" data-testid="informe-prohibido">
        <p role="alert">{t('soloResponsable')}</p>
        <Link href={paths.campoCompleta(campoId)} className="underline">
          {t('volver')}
        </Link>
      </main>
    );
  }

  async function descargar(e: FormEvent) {
    e.preventDefault();
    setOk(false);
    setError(null);
    if (secciones.length === 0) return setError(t('errores.sinSecciones'));
    if (periodo === 'rango') {
      if (!desde || !hasta) return setError(t('errores.rangoIncompleto'));
      if (desde > hasta) return setError(t('errores.rangoInvalido'));
    }
    setBusy(true);
    try {
      const res = await fetch(
        `${API_BASE}/campos/${campoId}/informe?${informeQuery({ formato, secciones, periodo, desde, hasta })}`,
        { credentials: 'include', headers: { 'X-Requested-With': 'campos' } },
      );
      if (!res.ok) {
        setError(res.status === 403 ? t('errores.forbidden') : t('errores.generico'));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivo(res, `informe.${formato === 'pdf' ? 'pdf' : 'zip'}`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setOk(true);
    } catch {
      setError(t('errores.network_error'));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (s: InformeSeccion) =>
    setSecciones((cur) =>
      cur.includes(s)
        ? cur.filter((x) => x !== s)
        : INFORME_SECCIONES.filter((x) => x === s || cur.includes(x)),
    );

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 pb-28" data-testid="informe">
      <header className="space-y-1">
        <Link href={paths.campoCompleta(campoId)} className="text-sm text-cultivo underline">
          {t('volver')}
        </Link>
        <h1 className="text-2xl font-semibold">{t('titulo')}</h1>
        <p className="text-sm text-tinta-2">{t('intro', { campo: campo.name })}</p>
      </header>
      <ResumenSemanal campoId={campoId} />
      <form onSubmit={descargar} className="space-y-5">
        <fieldset className="space-y-1 rounded border-[1.5px] bg-superficie p-4">
          <legend className="px-1 text-lg font-semibold">{t('secciones')}</legend>
          {INFORME_SECCIONES.map((s) => (
            <label key={s} className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="size-5"
                checked={secciones.includes(s)}
                onChange={() => toggle(s)}
                data-testid={`seccion-${s}`}
              />
              {t(`seccion.${s}`)}
            </label>
          ))}
        </fieldset>

        <fieldset className="space-y-1 rounded border-[1.5px] bg-superficie p-4">
          <legend className="px-1 text-lg font-semibold">{t('periodo')}</legend>
          {(['actual', 'anterior', 'rango'] as const).map((p) => (
            <label key={p} className="flex min-h-12 items-center gap-3">
              <input
                type="radio"
                name="periodo"
                className="size-5"
                checked={periodo === p}
                onChange={() => setPeriodo(p)}
              />
              {t(`periodos.${p}`)}
            </label>
          ))}
          {periodo === 'rango' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">
                {t('desde')}
                <input
                  type="date"
                  className={inputCls}
                  value={desde}
                  onChange={(e) => setDesde(e.target.value)}
                />
              </label>
              <label className="text-sm">
                {t('hasta')}
                <input
                  type="date"
                  className={inputCls}
                  value={hasta}
                  onChange={(e) => setHasta(e.target.value)}
                />
              </label>
            </div>
          )}
        </fieldset>

        <fieldset className="space-y-1 rounded border-[1.5px] bg-superficie p-4">
          <legend className="px-1 text-lg font-semibold">{t('formato')}</legend>
          {(['pdf', 'csv'] as const).map((f) => (
            <label key={f} className="flex min-h-12 items-center gap-3">
              <input
                type="radio"
                name="formato"
                className="size-5"
                checked={formato === f}
                onChange={() => setFormato(f)}
              />
              {t(`formatos.${f}`)}
            </label>
          ))}
        </fieldset>

        <p className="text-sm text-tinta-2">{t('aviso')}</p>
        {error && (
          <p role="alert" className="text-peligro">
            {error}
          </p>
        )}
        {ok && (
          <p role="status" className="text-cultivo">
            {t('listo')}
          </p>
        )}
        <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t-[1.5px] bg-superficie p-3">
          <button
            type="submit"
            disabled={busy}
            className={`${btnPrimary} flex-1`}
            data-testid="descargar"
          >
            {busy ? t('descargando') : t('descargar')}
          </button>
        </div>
      </form>
    </main>
  );
}
