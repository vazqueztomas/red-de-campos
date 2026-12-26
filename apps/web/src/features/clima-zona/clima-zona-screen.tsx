'use client';

import {
  type LluviasZonasDto,
  MIN_CAMPOS_ZONA,
  type PeriodoZona,
  type PronosticoDto,
} from '@campos/shared/lluvias-zona';
import type { RecorridoCampoDto } from '@campos/shared/recorrido';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { COLORES, etiquetasDe } from './escala';
import { type PuntoMapa, ZonaMap } from './zona-map';

const PERIODOS: PeriodoZona[] = ['7d', '30d', 'campana'];

type Lugar = { campoId: string } | { punto: PuntoMapa };

export function ClimaZonaScreen({ campoId }: { campoId?: string }) {
  const t = useTranslations('climaZona');
  const [periodo, setPeriodo] = useState<PeriodoZona>('7d');
  const [zonas, setZonas] = useState<LluviasZonasDto | null>(null);
  const [zonasError, setZonasError] = useState(false);
  const [misCampos, setMisCampos] = useState<RecorridoCampoDto[]>([]);
  const [lugar, setLugar] = useState<Lugar | null>(campoId ? { campoId } : null);
  const [pron, setPron] = useState<PronosticoDto | null>(null);
  const [pronEstado, setPronEstado] = useState<'idle' | 'cargando' | 'error'>('idle');
  const [geo, setGeo] = useState<'idle' | 'buscando' | 'error'>('idle');

  const cargarZonas = useCallback(async () => {
    setZonasError(false);
    try {
      setZonas(await api<LluviasZonasDto>('/lluvias/zonas', { query: { periodo } }));
    } catch {
      setZonasError(true);
    }
  }, [periodo]);

  useEffect(() => {
    void cargarZonas();
  }, [cargarZonas]);

  useEffect(() => {
    api<{ items: RecorridoCampoDto[] }>('/me/recorrido/campos')
      .then((r) => setMisCampos(r.items))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!lugar) return;
    let vivo = true;
    setPronEstado('cargando');
    const query =
      'campoId' in lugar
        ? { campoId: lugar.campoId }
        : { lat: lugar.punto.lat, lng: lugar.punto.lng };
    api<PronosticoDto>('/pronostico', { query })
      .then((p) => {
        if (!vivo) return;
        setPron(p);
        setPronEstado('idle');
      })
      .catch(() => {
        if (!vivo) return;
        setPron(null);
        setPronEstado('error');
      });
    return () => {
      vivo = false;
    };
  }, [lugar]);

  const usarUbicacion = () => {
    if (!navigator.geolocation) return setGeo('error');
    setGeo('buscando');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGeo('idle');
        setLugar({ punto: { lat: p.coords.latitude, lng: p.coords.longitude } });
      },
      () => setGeo('error'),
      { timeout: 10_000 },
    );
  };

  const campoElegido = lugar && 'campoId' in lugar ? lugar.campoId : '';
  const marcador = pron ? { lat: pron.lugar.lat, lng: pron.lugar.lng } : null;
  const maxMm = Math.max(5, ...(pron?.dias.map((d) => d.mm) ?? []));
  const sinCeldasCampos = zonas && !zonas.celdas.some((c) => c.fuente === 'campos');

  return (
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="text-2xl leading-tight">{t('title')}</h1>
      <p className="mt-1 text-sm text-tinta-2">{t('intro')}</p>

      <fieldset className="mt-4 flex gap-2 border-0 p-0">
        <legend className="sr-only">{t('periodo.label')}</legend>
        {PERIODOS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={periodo === p}
            onClick={() => setPeriodo(p)}
            className={`min-h-12 flex-1 rounded border-[1.5px] px-3 font-semibold ${
              periodo === p
                ? 'border-cultivo bg-cultivo text-white'
                : 'border-linea-fuerte bg-superficie'
            }`}
          >
            {t(`periodo.${p}`)}
          </button>
        ))}
      </fieldset>

      <section aria-label={t('mapa.label')} className="mt-3">
        <ZonaMap zonas={zonas} lugar={marcador} onPick={(punto) => setLugar({ punto })} />
        {zonasError && (
          <p role="alert" className="mt-2 text-sm">
            {t('mapa.error')}{' '}
            <button type="button" className="underline" onClick={() => void cargarZonas()}>
              {t('mapa.reintentar')}
            </button>
          </p>
        )}
        {sinCeldasCampos && (
          <p className="mt-2 text-sm text-tinta-2">{t('mapa.vacio', { min: MIN_CAMPOS_ZONA })}</p>
        )}
        <div className="mt-3 text-sm">
          <p className="font-semibold">{t('leyenda.titulo')}</p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1" data-testid="leyenda">
            {etiquetasDe(periodo).map((e, i) => (
              <li key={e} className="flex items-center gap-1">
                <span
                  className="inline-block size-4 rounded-sm border border-linea-fuerte"
                  style={{ background: COLORES[i] }}
                  aria-hidden="true"
                />
                {e} mm
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-tinta-2">
            {t('leyenda.campos', { min: MIN_CAMPOS_ZONA })}
          </p>
          <p className="text-xs text-tinta-2">{t('leyenda.estimada')}</p>
        </div>
      </section>

      <section className="mt-6" aria-labelledby="donde">
        <h2 id="donde" className="text-lg">
          {t('donde.titulo')}
        </h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {misCampos.length > 0 && (
            <select
              aria-label={t('donde.miCampo')}
              value={campoElegido}
              onChange={(e) => e.target.value && setLugar({ campoId: e.target.value })}
              className="min-h-12 min-w-0 flex-1 rounded border-[1.5px] border-linea-fuerte bg-superficie px-3"
            >
              <option value="">{t('donde.elegirCampo')}</option>
              {misCampos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={usarUbicacion}
            className="min-h-12 rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {geo === 'buscando' ? t('donde.buscando') : t('donde.miUbicacion')}
          </button>
        </div>
        {geo === 'error' && (
          <p role="alert" className="mt-2 text-sm">
            {t('donde.sinUbicacion')}
          </p>
        )}
        <p className="mt-2 text-sm text-tinta-2">
          {t('donde.tocarMapa')} {t('donde.otroCampo')}{' '}
          <Link href={paths.buscar()} className="underline">
            {t('donde.buscar')}
          </Link>
        </p>
      </section>

      <section className="mt-6" aria-labelledby="pronostico" data-testid="pronostico">
        <h2 id="pronostico" className="text-lg">
          {t('pronostico.titulo')}
        </h2>
        {!lugar && <p className="mt-2 text-sm text-tinta-2">{t('pronostico.vacio')}</p>}
        {pronEstado === 'cargando' && <p className="mt-2 text-sm">{t('pronostico.cargando')}</p>}
        {pronEstado === 'error' && (
          <p role="alert" className="mt-2 text-sm">
            {t('pronostico.error')}
          </p>
        )}
        {pron && pronEstado === 'idle' && (
          <div className="mt-2">
            <p className="font-semibold">
              {pron.lugar.tipo === 'campo' && pron.lugar.nombre
                ? t('pronostico.lugarCampo', { nombre: pron.lugar.nombre })
                : t('pronostico.lugarPunto')}
            </p>
            {pron.lugar.aproximado && (
              <p className="text-xs text-tinta-2">{t('pronostico.aproximado')}</p>
            )}
            {pron.dias.length === 0 ? (
              <p className="mt-2 text-sm">{t('pronostico.noDisponible')}</p>
            ) : (
              <>
                <dl className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded border border-linea p-3">
                    <dt className="text-xs text-tinta-2">{t('pronostico.tresDias')}</dt>
                    <dd className="text-xl font-bold" data-testid="mm3d">
                      {pron.mm3d === null ? '–' : t('pronostico.mm', { mm: pron.mm3d })}
                    </dd>
                  </div>
                  <div className="rounded border border-linea p-3">
                    <dt className="text-xs text-tinta-2">{t('pronostico.sieteDias')}</dt>
                    <dd className="text-xl font-bold" data-testid="mm7d">
                      {pron.mm7d === null ? '–' : t('pronostico.mm', { mm: pron.mm7d })}
                    </dd>
                  </div>
                </dl>
                <ul className="mt-3 flex flex-col gap-1" data-testid="dias">
                  {pron.dias.map((d, i) => (
                    <li key={d.fecha} className="flex items-center gap-2 text-sm">
                      <span className="w-20 shrink-0">
                        {i === 0
                          ? t('pronostico.hoy')
                          : t('pronostico.dia', { fecha: new Date(`${d.fecha}T12:00:00Z`) })}
                      </span>
                      <span className="h-3 flex-1 rounded-sm bg-linea" aria-hidden="true">
                        <span
                          className="block h-3 rounded-sm"
                          style={{ width: `${(d.mm / maxMm) * 100}%`, background: COLORES[3] }}
                        />
                      </span>
                      <span className="w-16 shrink-0 text-right font-semibold">
                        {t('pronostico.mm', { mm: d.mm })}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>

      <section className="mt-6 text-xs text-tinta-2" aria-labelledby="fuentes">
        <h2 id="fuentes" className="text-sm font-semibold text-tinta">
          {t('fuentes.titulo')}
        </h2>
        <ul className="mt-1 list-disc pl-4">
          <li>{t('fuentes.campos', { min: MIN_CAMPOS_ZONA })}</li>
          {zonas?.fuenteEstimada && (
            <li>
              {t('fuentes.estimada', {
                nombre: zonas.fuenteEstimada.nombre,
                licencia: zonas.fuenteEstimada.licencia,
              })}
            </li>
          )}
          {pron?.fuente && (
            <li>
              {t('fuentes.pronostico', {
                nombre: pron.fuente.nombre,
                licencia: pron.fuente.licencia,
              })}
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
