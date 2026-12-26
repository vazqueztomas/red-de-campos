'use client';

import type { FichaCultivo, FichaLote } from '@campos/shared/ficha';
import { armarRotacion } from '@campos/shared/rotacion';
import type { AnalisisOut } from '@campos/shared/suelo';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { CargaGate, puedeEscribir } from '@/features/carga/use-campo-carga';
import { campanaDefault, parseNum } from '@/features/carga/util';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import { IndiceVerde } from './ndvi';

export interface LoteFichaData {
  lote: FichaLote;
  campanaActual: string;
  cultivos: FichaCultivo[];
  analisis: AnalisisOut[];
}

const TABS = ['resumen', 'rotacion', 'suelo', 'ajustes'] as const;
const CULTIVOS = ['Soja', 'Maíz', 'Trigo', 'Girasol', 'Sorgo', 'Cebada', 'Alfalfa', 'Pastura'];
const fmtFecha = (f: string) =>
  new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${f.slice(0, 10)}T00:00:00Z`),
  );

export function LoteFicha({ campoId, loteId }: { campoId: string; loteId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="novedad" testId="lote-ficha">
      {(_campo, rol) => (
        <LoteFichaContenido campoId={campoId} loteId={loteId} escribe={puedeEscribir(rol)} />
      )}
    </CargaGate>
  );
}

function LoteFichaContenido({
  campoId,
  loteId,
  escribe,
}: {
  campoId: string;
  loteId: string;
  escribe: boolean;
}) {
  const t = useTranslations('lote.ficha');
  const [data, setData] = useState<LoteFichaData | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<TabId>('resumen');

  const cargar = useCallback(async () => {
    try {
      setData(await api<LoteFichaData>(`/lotes/${loteId}/ficha`));
      setError(false);
    } catch {
      setError(true);
    }
  }, [loteId]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (error) {
    return (
      <p role="alert" className="text-peligro">
        {t('error')}
      </p>
    );
  }
  if (!data) return <p role="status">{t('cargando')}</p>;

  const { lote } = data;
  const irA = (id: TabId) => {
    setTab(id);
    if (typeof window !== 'undefined') window.scrollTo?.({ top: 0 });
  };
  return (
    <div className="flex flex-col gap-5 pb-4" data-testid="lote-ficha-listo">
      <header className="space-y-1">
        <Link href={paths.campoCompleta(campoId)} className="text-sm text-cultivo underline">
          {t('volver')}
        </Link>
        <h1 className="text-2xl leading-tight">
          {lote.name}
          {lote.codigo && (
            <span className="ml-2 text-tinta-2">{t('codigo', { codigo: lote.codigo })}</span>
          )}
        </h1>
        {lote.superficieHa != null && (
          <p className="text-sm text-tinta-2">{t('superficie', { ha: lote.superficieHa })}</p>
        )}
        {!escribe && <p className="text-sm text-tinta-2">{t('lectura')}</p>}
      </header>

      <section
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="space-y-5"
      >
        {tab === 'resumen' && (
          <>
            <IndiceVerde loteId={loteId} />
            <section className="space-y-2" aria-labelledby="rot-resumen-h">
              <h2 id="rot-resumen-h" className="text-lg font-semibold">
                {t('rotacion.titulo')}
              </h2>
              <RotacionTarjetas data={data} />
            </section>
            <div className="overflow-hidden rounded border-[1.5px] bg-superficie">
              <FilaIr
                label={t('rotacion.titulo')}
                value={String(data.cultivos.length)}
                onClick={() => irA('rotacion')}
                borde
              />
              <FilaIr
                label={t('suelo.titulo')}
                value={String(data.analisis.length)}
                onClick={() => irA('suelo')}
                borde
              />
              <FilaIr label={t('config.titulo')} onClick={() => irA('ajustes')} />
            </div>
          </>
        )}
        {tab === 'rotacion' && <Rotacion data={data} escribe={escribe} onCambio={cargar} />}
        {tab === 'suelo' && (
          <Suelo data={data} campoId={campoId} escribe={escribe} onCambio={cargar} />
        )}
        {tab === 'ajustes' && <Config lote={lote} escribe={escribe} onCambio={cargar} />}
      </section>

      <div
        role="tablist"
        aria-label={t('secciones')}
        className="sticky top-0 z-30 order-first flex border-b-[1.5px] border-linea bg-fondo px-1"
      >
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => irA(id)}
            className={`min-h-12 flex-1 border-b-[3px] px-1 text-sm ${tab === id ? 'border-cultivo font-semibold text-cultivo' : 'border-transparent text-tinta-2'}`}
          >
            {t(`tabs.${id}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

type TabId = (typeof TABS)[number];

function FilaIr({
  label,
  value,
  onClick,
  borde = false,
}: {
  label: string;
  value?: string;
  onClick: () => void;
  borde?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-14 w-full items-center justify-between px-4 text-left ${borde ? 'border-b' : ''}`}
    >
      <span className="font-semibold">{label}</span>
      <span className="font-semibold">{value ? `${value} ›` : '›'}</span>
    </button>
  );
}

function CultivoLinea({ c, t }: { c: FichaCultivo; t: ReturnType<typeof useTranslations> }) {
  return (
    <span>
      <span className="font-medium">{c.cultivo}</span>
      {c.rindeKgHa != null && (
        <span className="text-tinta-2"> · {t('rinde', { kg: c.rindeKgHa })}</span>
      )}
    </span>
  );
}

function RotacionTarjetas({ data }: { data: LoteFichaData }) {
  const t = useTranslations('lote.ficha.rotacion');
  const rot = armarRotacion(data.cultivos, data.campanaActual);
  const tarjetas = [
    {
      id: 'antecesor',
      titulo: t('antecesor'),
      items: rot.antecesor,
      extra: rot.antecesor[0]?.campana,
    },
    { id: 'actual', titulo: t('actual'), items: rot.actuales, extra: data.campanaActual },
    {
      id: 'siguiente',
      titulo: t('siguiente'),
      items: rot.siguiente,
      extra: rot.siguiente[0] ? `${rot.siguiente[0].campana} · ${t('planificado')}` : undefined,
    },
  ];

  return (
    <>
      <div className="grid grid-cols-3 gap-2 text-sm" data-testid="rotacion-tarjetas">
        {tarjetas.map((x) => (
          <div
            key={x.id}
            className="rounded border-[1.5px] bg-superficie p-3"
            data-testid={`rot-${x.id}`}
          >
            <span className="block text-xs uppercase text-tinta-2">{x.titulo}</span>
            {x.items.length === 0 ? (
              <span className="text-tinta-2">{t('sinDato')}</span>
            ) : (
              x.items.map((c) => (
                <span key={c.id} className="block">
                  <CultivoLinea c={c} t={t} />
                </span>
              ))
            )}
            {x.extra && x.items.length > 0 && (
              <span className="block text-xs text-tinta-2">{x.extra}</span>
            )}
          </div>
        ))}
      </div>
      {rot.repetidos.length > 0 && (
        <p role="note" className="text-sm text-peligro">
          {t('repetido', { cultivos: rot.repetidos.join(', ') })}
        </p>
      )}
    </>
  );
}

function Rotacion({
  data,
  escribe,
  onCambio,
}: {
  data: LoteFichaData;
  escribe: boolean;
  onCambio: () => void;
}) {
  const t = useTranslations('lote.ficha.rotacion');
  const [campana, setCampana] = useState(() => campanaDefault());
  const [cultivo, setCultivo] = useState('');
  const [siembra, setSiembra] = useState('');
  const [cosecha, setCosecha] = useState('');
  const [rinde, setRinde] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!/^\d{4}(\/\d{2})?$/.test(campana.trim())) return setError(t('errores.campana'));
    if (!cultivo.trim()) return setError(t('errores.cultivo'));
    const kg = parseNum(rinde);
    setBusy(true);
    try {
      await api(`/lotes/${data.lote.id}/cultivos`, {
        method: 'POST',
        body: {
          campana: campana.trim(),
          cultivo: cultivo.trim(),
          fechaSiembra: siembra || null,
          fechaCosecha: cosecha || null,
          rindeKgHa: kg === null || Number.isNaN(kg) ? null : kg,
        },
      });
      setCultivo('');
      setSiembra('');
      setCosecha('');
      setRinde('');
      onCambio();
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setBusy(false);
    }
  }

  async function quitar(c: FichaCultivo) {
    await api(`/lotes/${data.lote.id}/cultivos/${c.id}`, { method: 'DELETE' });
    onCambio();
  }

  return (
    <section className="space-y-3" aria-labelledby="rot-h">
      <h2 id="rot-h" className="text-lg font-semibold">
        {t('titulo')}
      </h2>
      <p className="text-sm text-tinta-2">{t('ayuda')}</p>
      <RotacionTarjetas data={data} />
      {data.cultivos.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">{t('historial')}</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {[...data.cultivos]
              .sort(
                (a, b) => b.campana.localeCompare(a.campana) || a.cultivo.localeCompare(b.cultivo),
              )
              .map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <span>
                    {c.campana} · <CultivoLinea c={c} t={t} />
                  </span>
                  {escribe && (
                    <button
                      type="button"
                      className="min-h-12 px-2 text-peligro underline"
                      aria-label={t('borrar', { cultivo: c.cultivo, campana: c.campana })}
                      onClick={() => void quitar(c)}
                    >
                      ✕
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </details>
      )}
      {escribe && (
        <details className="rounded border-[1.5px] p-3">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold text-cultivo">
            + {t('agregar')}
          </summary>
          <form onSubmit={onSubmit} className="mt-3 space-y-3" noValidate>
            <label className="block">
              <span className="text-sm font-semibold">{t('campana')}</span>
              <input
                className={inputCls}
                value={campana}
                onChange={(e) => setCampana(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t('cultivo')}</span>
              <input
                className={inputCls}
                list="lote-cultivos"
                value={cultivo}
                maxLength={80}
                onChange={(e) => setCultivo(e.target.value)}
              />
              <datalist id="lote-cultivos">
                {CULTIVOS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t('siembra')}</span>
              <input
                type="date"
                className={inputCls}
                value={siembra}
                onChange={(e) => setSiembra(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t('cosecha')}</span>
              <input
                type="date"
                className={inputCls}
                value={cosecha}
                onChange={(e) => setCosecha(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t('rindeCampo')}</span>
              <input
                className={inputCls}
                inputMode="decimal"
                value={rinde}
                onChange={(e) => setRinde(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-peligro">
                {error}
              </p>
            )}
            <button type="submit" className={btnPrimary} disabled={busy}>
              {t('guardar')}
            </button>
          </form>
        </details>
      )}
    </section>
  );
}

function hoyIso() {
  return new Date().toISOString().slice(0, 10);
}

function Suelo({
  data,
  campoId,
  escribe,
  onCambio,
}: {
  data: LoteFichaData;
  campoId: string;
  escribe: boolean;
  onCambio: () => void;
}) {
  const t = useTranslations('lote.ficha.suelo');
  const [fecha, setFecha] = useState(hoyIso);
  const [lab, setLab] = useState('');
  const [ph, setPh] = useState('');
  const [mo, setMo] = useState('');
  const [p, setP] = useState('');
  const [n, setN] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return setError(t('errores.fecha'));
    const vals = [ph, mo, p, n].map(parseNum);
    if (vals.some((v) => v !== null && Number.isNaN(v))) return setError(t('errores.numero'));
    setBusy(true);
    try {
      await api(`/campos/${campoId}/analisis-suelo`, {
        method: 'POST',
        body: {
          loteId: data.lote.id,
          fecha,
          laboratorio: lab.trim() || null,
          ph: vals[0],
          moPct: vals[1],
          pPpm: vals[2],
          nNitratosPpm: vals[3],
        },
      });
      setLab('');
      setPh('');
      setMo('');
      setP('');
      setN('');
      onCambio();
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setBusy(false);
    }
  }

  const num = (v: number | null) => (v == null ? '—' : String(v));
  return (
    <section className="space-y-3" aria-labelledby="suelo-h">
      <h2 id="suelo-h" className="text-lg font-semibold">
        {t('titulo')}
      </h2>
      {data.analisis.length === 0 ? (
        <p className="text-sm text-tinta-2">{t('vacio')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="px-2 py-1 text-left font-medium">{t('fecha')}</th>
                <th className="px-2 py-1 text-left font-medium">{t('ph')}</th>
                <th className="px-2 py-1 text-left font-medium">{t('mo')}</th>
                <th className="px-2 py-1 text-left font-medium">{t('p')}</th>
                <th className="px-2 py-1 text-left font-medium">{t('nitratos')}</th>
                <th className="px-2 py-1" />
              </tr>
            </thead>
            <tbody>
              {data.analisis.map((a) => (
                <tr key={a.id}>
                  <td className="px-2 py-1">{fmtFecha(a.fecha)}</td>
                  <td className="px-2 py-1">{num(a.ph)}</td>
                  <td className="px-2 py-1">{num(a.moPct)}</td>
                  <td className="px-2 py-1">{num(a.pPpm)}</td>
                  <td className="px-2 py-1">{num(a.nNitratosPpm)}</td>
                  <td className="px-2 py-1">
                    {a.pdfUrl && (
                      <a
                        href={a.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cultivo underline"
                      >
                        {t('pdf')}
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {escribe && (
        <details className="rounded border-[1.5px] p-3">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold text-cultivo">
            + {t('agregar')}
          </summary>
          <form onSubmit={onSubmit} className="mt-3 space-y-3" noValidate>
            <label className="block">
              <span className="text-sm font-semibold">{t('fecha')}</span>
              <input
                type="date"
                className={inputCls}
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-semibold">{t('laboratorio')}</span>
              <input
                className={inputCls}
                value={lab}
                maxLength={120}
                onChange={(e) => setLab(e.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ['ph', ph, setPh],
                  ['mo', mo, setMo],
                  ['p', p, setP],
                  ['nitratos', n, setN],
                ] as const
              ).map(([k, v, set]) => (
                <label key={k} className="block">
                  <span className="text-sm font-semibold">{t(k)}</span>
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    value={v}
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
              ))}
            </div>
            {error && (
              <p role="alert" className="text-sm text-peligro">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <button type="submit" className={btnPrimary} disabled={busy}>
                {t('guardar')}
              </button>
              <Link href={paths.sueloNuevo(campoId)} className={btnSecondary}>
                {t('detalleCompleto')}
              </Link>
            </div>
          </form>
        </details>
      )}
    </section>
  );
}

function Config({
  lote,
  escribe,
  onCambio,
}: {
  lote: FichaLote;
  escribe: boolean;
  onCambio: () => void;
}) {
  const t = useTranslations('lote.ficha.config');
  const [name, setName] = useState(lote.name);
  const [codigo, setCodigo] = useState(lote.codigo ?? '');
  const [sup, setSup] = useState(lote.superficieHa != null ? String(lote.superficieHa) : '');
  const [tipo, setTipo] = useState(lote.tipoSuelo ?? '');
  const [serie, setSerie] = useState(lote.serieSuelo ?? '');
  const [aptitud, setAptitud] = useState<string>(lote.aptitud ?? '');
  const [notas, setNotas] = useState(lote.notas ?? '');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    setOk(false);
    if (!name.trim()) return setError(t('errores.nombre'));
    const ha = parseNum(sup);
    if (ha !== null && (Number.isNaN(ha) || ha <= 0)) return setError(t('errores.superficie'));
    setBusy(true);
    try {
      await api(`/lotes/${lote.id}`, {
        method: 'PATCH',
        body: {
          name: name.trim(),
          codigo: codigo.trim() || null,
          superficieHa: ha,
          tipoSuelo: tipo.trim() || null,
          serieSuelo: serie.trim() || null,
          aptitud: aptitud || null,
          notas: notas.trim() || null,
        },
      });
      setOk(true);
      onCambio();
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="cfg-h">
      <h2 id="cfg-h" className="text-lg font-semibold">
        {t('titulo')}
      </h2>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <fieldset disabled={!escribe} className="space-y-3">
          <label className="block">
            <span className="text-sm font-semibold">{t('nombre')}</span>
            <input
              className={inputCls}
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t('codigo')}</span>
            <input
              className={inputCls}
              value={codigo}
              maxLength={20}
              onChange={(e) => setCodigo(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t('superficie')}</span>
            <input
              className={inputCls}
              inputMode="decimal"
              value={sup}
              onChange={(e) => setSup(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t('tipoSuelo')}</span>
            <input
              className={inputCls}
              value={tipo}
              maxLength={120}
              onChange={(e) => setTipo(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t('serieSuelo')}</span>
            <input
              className={inputCls}
              value={serie}
              maxLength={120}
              onChange={(e) => setSerie(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t('aptitud')}</span>
            <select
              className={inputCls}
              value={aptitud}
              onChange={(e) => setAptitud(e.target.value)}
            >
              {['', 'agricola', 'ganadero', 'mixto'].map((a) => (
                <option key={a} value={a}>
                  {t(`aptitudes.${a}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-semibold">{t('notas')}</span>
            <textarea
              className={`${inputCls} min-h-24`}
              value={notas}
              maxLength={2000}
              onChange={(e) => setNotas(e.target.value)}
            />
            <span className="text-sm text-tinta-2">{t('notasAyuda')}</span>
          </label>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-peligro">
            {error}
          </p>
        )}
        {ok && <p role="status">{t('guardado')}</p>}
        {escribe && (
          <button type="submit" className={btnPrimary} disabled={busy}>
            {t('guardar')}
          </button>
        )}
      </form>
    </section>
  );
}
