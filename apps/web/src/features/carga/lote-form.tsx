'use client';

import { CreateLoteInput } from '@campos/shared/lotes';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { StickyActions } from '@/components/ui/sticky-actions';
import { btnPrimary, btnSecondary, inputCls } from '@/features/campo-form/ui';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { paths } from '@/lib/routes';
import type { LoteMapaModo, LotePoint, LotePolygon } from './lote-mapa';
import { LoteMapaLazy } from './lote-mapa-lazy';
import { type CampoCarga, CargaGate } from './use-campo-carga';
import { parseNum, ringAreaHa } from './util';

export function LoteNuevo({ campoId }: { campoId: string }) {
  return (
    <CargaGate campoId={campoId} permiso="datos" testId="lote-nuevo">
      {(campo, rol) => <LoteFormulario campo={campo} esResponsable={rol === 'responsable'} />}
    </CargaGate>
  );
}

function LoteFormulario({ campo, esResponsable }: { campo: CampoCarga; esResponsable: boolean }) {
  const t = useTranslations('carga.lote');
  const tc = useTranslations('carga.comun');
  const [modoLotes, setModoLotes] = useState(campo.modoLotes);
  const [activando, setActivando] = useState(false);
  const [name, setName] = useState('');
  const [codigo, setCodigo] = useState('');
  const [superficie, setSuperficie] = useState('');
  const [tipoSuelo, setTipoSuelo] = useState('');
  const [serieSuelo, setSerieSuelo] = useState('');
  const [aptitud, setAptitud] = useState('');
  const [modo, setModo] = useState<LoteMapaModo>('poligono');
  const [polygon, setPolygon] = useState<LotePolygon | null>(null);
  const [punto, setPunto] = useState<LotePoint | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creado, setCreado] = useState<{ id: string; name: string } | null>(null);

  const areaCalculada = polygon?.coordinates[0] ? ringAreaHa(polygon.coordinates[0]) : null;

  async function activarModo() {
    setActivando(true);
    setError(null);
    try {
      await api(`/campos/${campo.id}`, { method: 'PATCH', body: { modoLotes: true } });
      setModoLotes(true);
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setActivando(false);
    }
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!name.trim()) return setError(t('errores.nombreVacio'));
    const sup = parseNum(superficie);
    if (sup !== null && (Number.isNaN(sup) || sup <= 0)) return setError(t('errores.superficie'));
    if (modo === 'poligono' && !polygon) return setError(t('errores.poligonoFaltante'));
    if (modo === 'punto' && !punto) return setError(t('errores.puntoFaltante'));

    const body = {
      name: name.trim(),
      ...(codigo.trim() ? { codigo: codigo.trim() } : {}),
      ...(sup !== null ? { superficieHa: sup } : {}),
      ...(modo === 'poligono' && polygon ? { geom: polygon } : {}),
      ...(modo === 'punto' && punto ? { punto } : {}),
      ...(tipoSuelo.trim() ? { tipoSuelo: tipoSuelo.trim() } : {}),
      ...(serieSuelo.trim() ? { serieSuelo: serieSuelo.trim() } : {}),
      ...(aptitud ? { aptitud } : {}),
    };
    const parsed = CreateLoteInput.safeParse(body);
    if (!parsed.success) return setError(t('errores.validation_error'));

    setBusy(true);
    try {
      const lote = await api<{ id: string; name: string }>(`/campos/${campo.id}/lotes`, {
        method: 'POST',
        body: parsed.data,
      });
      setCreado({ id: lote.id, name: lote.name });
    } catch (e) {
      setError(errorMessage(t, 'errores', e, 'errores.generico'));
    } finally {
      setBusy(false);
    }
  }

  function crearOtro() {
    setCreado(null);
    setName('');
    setSuperficie('');
    setTipoSuelo('');
    setSerieSuelo('');
    setAptitud('');
    setPolygon(null);
    setPunto(null);
  }

  if (creado) {
    return (
      <section className="space-y-3" data-testid="lote-creado">
        <h1 className="text-2xl font-semibold">{t('titulo')}</h1>
        <p role="status">
          {t('guardado')} «{creado.name}»
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={paths.cultivoNuevo(campo.id, creado.id)} className={btnPrimary}>
            {t('agregarCultivo')}
          </Link>
          <button type="button" className={btnSecondary} onClick={crearOtro}>
            {t('crearOtro')}
          </button>
          <Link href={paths.campoCompleta(campo.id)} className="self-center underline">
            {tc('volver')}
          </Link>
        </div>
      </section>
    );
  }

  if (!modoLotes) {
    return (
      <section className="space-y-3" data-testid="lote-modo-simple">
        <h1 className="text-2xl font-semibold">{t('modoSimple.titulo')}</h1>
        <p>{t('modoSimple.cuerpo')}</p>
        {esResponsable ? (
          <button type="button" className={btnPrimary} disabled={activando} onClick={activarModo}>
            {activando ? t('modoSimple.activando') : t('modoSimple.activar')}
          </button>
        ) : (
          <p role="alert">{t('modoSimple.soloResponsable')}</p>
        )}
        {error && (
          <p role="alert" className="text-sm text-peligro">
            {error}
          </p>
        )}
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 pb-28" noValidate>
      <h1 className="text-2xl font-semibold">{t('titulo')}</h1>
      <label className="block">
        <span className="text-sm font-semibold">{t('nombre')}</span>
        <input
          className={inputCls}
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <fieldset className="space-y-2">
        <legend className="font-medium">{t('ubicacion')}</legend>
        <div className="flex flex-wrap gap-4">
          {(['poligono', 'punto', 'ninguno'] as const).map((m) => (
            <label key={m} className="flex items-center gap-2">
              <input type="radio" name="modo" checked={modo === m} onChange={() => setModo(m)} />
              {t(`modo.${m}`)}
            </label>
          ))}
        </div>
        {modo !== 'ninguno' && (
          <>
            <p className="text-sm text-tinta-2">
              {modo === 'poligono' ? t('ayudaPoligono') : t('ayudaPunto')}
            </p>
            <LoteMapaLazy
              modo={modo}
              punto={punto}
              polygon={polygon}
              onPolygon={setPolygon}
              onPunto={setPunto}
              center={campo.location ? [campo.location.lng, campo.location.lat] : undefined}
            />
          </>
        )}
        {modo === 'poligono' && polygon && (
          <div className="space-y-1 text-sm">
            <p role="status">{t('poligonoListo')}</p>
            {areaCalculada !== null && areaCalculada > 0 && (
              <p className="flex flex-wrap items-center gap-3">
                {t('superficieCalculada', { ha: areaCalculada.toFixed(1) })}
                <button
                  type="button"
                  className="underline"
                  onClick={() => setSuperficie(areaCalculada.toFixed(1))}
                >
                  {t('usarSuperficie')}
                </button>
              </p>
            )}
          </div>
        )}
        {modo === 'punto' && punto && (
          <p role="status" className="text-sm">
            {t('puntoListo', {
              lat: punto.coordinates[1].toFixed(5),
              lng: punto.coordinates[0].toFixed(5),
            })}
          </p>
        )}
      </fieldset>

      <label className="block">
        <span className="text-sm font-semibold">{t('superficie')}</span>
        <input
          className={inputCls}
          inputMode="decimal"
          value={superficie}
          onChange={(e) => setSuperficie(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('tipoSuelo')}</span>
        <input
          className={inputCls}
          value={tipoSuelo}
          onChange={(e) => setTipoSuelo(e.target.value)}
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
        <span className="text-sm font-semibold">{t('serieSuelo')}</span>
        <input
          className={inputCls}
          value={serieSuelo}
          onChange={(e) => setSerieSuelo(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="text-sm font-semibold">{t('aptitud')}</span>
        <select className={inputCls} value={aptitud} onChange={(e) => setAptitud(e.target.value)}>
          {(['', 'agricola', 'ganadero', 'mixto'] as const).map((a) => (
            <option key={a} value={a}>
              {t(`aptitudes.${a}`)}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p role="alert" className="text-sm text-peligro">
          {error}
        </p>
      )}
      <StickyActions>
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy ? t('guardando') : t('guardar')}
        </button>
      </StickyActions>
    </form>
  );
}
