'use client';

import {
  linkGoogleMaps,
  medirOrden,
  type Parada,
  type Plan,
  type Punto,
  planificarRecorrido,
  type RecorridoCampoDto,
} from '@campos/shared/recorrido';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { RecorridoMap } from './recorrido-map';

const DAY_MS = 86_400_000;
const MOJADO_MM = 20;

type Inicio = 'libre' | 'ubicacion';

function venceEnDias(expiresAt: string | null, now: Date): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS));
}

function aParada(c: RecorridoCampoDto, now: Date): Parada {
  return {
    id: c.id,
    lat: c.lat,
    lng: c.lng,
    mm: c.lluviaMm,
    venceEnDias: venceEnDias(c.expiresAt, now),
  };
}

export function RecorridoScreen({ now }: { now?: Date }) {
  const t = useTranslations('recorrido');
  const tc = useTranslations('common');
  const [clock] = useState(() => now ?? new Date());
  const [items, setItems] = useState<RecorridoCampoDto[] | null>(null);
  const [dias, setDias] = useState(5);
  const [error, setError] = useState(false);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [modoInicio, setModoInicio] = useState<Inicio>('libre');
  const [ubicacion, setUbicacion] = useState<Punto | null>(null);
  const [geoEstado, setGeoEstado] = useState<'idle' | 'buscando' | 'ok' | 'error'>('idle');
  const [orden, setOrden] = useState<string[] | null>(null);
  const [sugerido, setSugerido] = useState<string[] | null>(null);
  const [inicioUsado, setInicioUsado] = useState<Punto | null>(null);
  const [sinElegir, setSinElegir] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await api<{ dias: number; items: RecorridoCampoDto[] }>('/me/recorrido/campos');
      setItems(res.items);
      setDias(res.dias);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const porId = useMemo(() => new Map((items ?? []).map((c) => [c.id, c])), [items]);

  const toggle = (id: string) => {
    setSinElegir(false);
    setElegidos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const pedirUbicacion = (): Promise<Punto | null> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoEstado('error');
      return Promise.resolve(null);
    }
    setGeoEstado('buscando');
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setUbicacion(p);
          setGeoEstado('ok');
          resolve(p);
        },
        () => {
          setGeoEstado('error');
          resolve(null);
        },
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
      );
    });
  };

  const elegirModo = (m: Inicio) => {
    setModoInicio(m);
    if (m === 'ubicacion' && !ubicacion) void pedirUbicacion();
  };

  const armar = async () => {
    if (!items || elegidos.size === 0) {
      setSinElegir(true);
      return;
    }
    let inicio: Punto | null = null;
    if (modoInicio === 'ubicacion') inicio = ubicacion ?? (await pedirUbicacion());
    const paradas = items.filter((c) => elegidos.has(c.id)).map((c) => aParada(c, clock));
    const plan = planificarRecorrido(paradas, { inicio, mojadoMm: MOJADO_MM });
    setInicioUsado(inicio);
    setOrden(plan.orden);
    setSugerido(plan.orden);
  };

  const mover = (idx: number, delta: -1 | 1) => {
    setOrden((prev) => {
      if (!prev) return prev;
      const j = idx + delta;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[j]] = [next[j]!, next[idx]!];
      return next;
    });
  };

  const paradasOrdenadas = useMemo(
    () =>
      (orden ?? [])
        .map((id) => porId.get(id))
        .filter((c): c is RecorridoCampoDto => c !== undefined),
    [orden, porId],
  );
  const plan: Plan | null = useMemo(
    () =>
      orden
        ? medirOrden(
            paradasOrdenadas.map((c) => aParada(c, clock)),
            inicioUsado,
          )
        : null,
    [orden, paradasOrdenadas, inicioUsado, clock],
  );
  const tramoDe = new Map(plan?.tramos.map((x) => [x.id, x]) ?? []);
  const reordenado = orden && sugerido && orden.join() !== sugerido.join();
  const gmaps = plan ? linkGoogleMaps(paradasOrdenadas, inicioUsado) : null;

  const tiempo = (min: number) =>
    min >= 60
      ? t('tiempo.horas', { h: Math.floor(min / 60), m: min % 60 })
      : t('tiempo.min', { m: min });

  function motivo(c: RecorridoCampoDto, i: number): string | null {
    const dv = venceEnDias(c.expiresAt, clock);
    if (dv !== null && dv <= 7 && i === 0) return t('motivo.vence', { days: dv });
    if ((c.lluviaMm ?? 0) >= MOJADO_MM) return t('motivo.mojado', { mm: c.lluviaMm ?? 0 });
    return null;
  }

  return (
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="text-2xl">{t('title')}</h1>
      <p className="mt-1 text-sm text-tinta-2">{t('intro')}</p>

      {error && (
        <div role="alert" className="mt-4 rounded border border-peligro p-3 text-sm">
          <p>{t('error')}</p>
          <button type="button" className="mt-2 underline" onClick={() => void load()}>
            {tc('retry')}
          </button>
        </div>
      )}
      {!error && items === null && <p className="mt-4 text-sm">{t('cargando')}</p>}
      {items && items.length === 0 && <p className="mt-4 text-sm">{t('vacio')}</p>}

      {items && items.length > 0 && (
        <>
          <section className="mt-6" data-testid="recorrido-campos">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl">{t('paso1')}</h2>
              <button
                type="button"
                className="min-h-11 font-semibold text-cultivo underline"
                onClick={() =>
                  setElegidos(
                    elegidos.size === items.length ? new Set() : new Set(items.map((c) => c.id)),
                  )
                }
              >
                {elegidos.size === items.length ? t('ninguno') : t('todos')}
              </button>
            </div>
            <ul className="mt-2 flex flex-col gap-2">
              {items.map((c) => {
                const dv = venceEnDias(c.expiresAt, clock);
                return (
                  <li key={c.id}>
                    <label className="flex min-h-14 cursor-pointer items-start gap-3 rounded border-[1.5px] bg-superficie p-3">
                      <input
                        type="checkbox"
                        className="mt-1 size-6 shrink-0"
                        checked={elegidos.has(c.id)}
                        onChange={() => toggle(c.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-lg font-bold">{c.name}</span>
                        <span className="block truncate text-sm text-tinta-2">
                          {c.localidad}
                          {c.area1Name ? `, ${c.area1Name}` : ''}
                        </span>
                        <span className="block text-sm text-tinta-2">
                          {c.lluviaMm !== null
                            ? t('lluvia', { mm: c.lluviaMm, dias })
                            : t('sinLluvia', { dias })}
                        </span>
                        {dv !== null && dv <= 7 && (
                          <span className="mt-1 inline-block rounded-md bg-aviso px-2 py-0.5 text-xs font-bold text-aviso-tinta">
                            {t('vence', { days: dv })}
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-sm" aria-live="polite">
              {t('seleccionados', { n: elegidos.size })}
            </p>
          </section>

          <section className="mt-6">
            <h2 className="text-xl">{t('paso2')}</h2>
            <div className="mt-2 flex flex-col gap-2">
              {(['libre', 'ubicacion'] as const).map((m) => (
                <label key={m} className="flex min-h-12 items-center gap-3">
                  <input
                    type="radio"
                    name="inicio"
                    className="size-6"
                    checked={modoInicio === m}
                    onChange={() => elegirModo(m)}
                  />
                  <span>{t(`inicio.${m}`)}</span>
                </label>
              ))}
            </div>
            {modoInicio === 'ubicacion' && geoEstado === 'buscando' && (
              <p className="mt-1 text-sm">{t('inicio.buscando')}</p>
            )}
            {modoInicio === 'ubicacion' && geoEstado === 'ok' && (
              <p className="mt-1 text-sm">{t('inicio.listo')}</p>
            )}
            {modoInicio === 'ubicacion' && geoEstado === 'error' && (
              <p role="alert" className="mt-1 text-sm text-peligro">
                {t('inicio.error')}
              </p>
            )}
          </section>

          <button
            type="button"
            data-testid="armar-recorrido"
            onClick={() => void armar()}
            className="mt-6 flex min-h-16 w-full items-center justify-center rounded bg-cultivo px-4 text-lg font-bold text-white"
          >
            {t('armar')}
          </button>
          {sinElegir && (
            <p role="alert" className="mt-2 text-sm text-peligro">
              {t('elegiAlMenos')}
            </p>
          )}
        </>
      )}

      {plan && (
        <section className="mt-8" data-testid="recorrido-resultado">
          <h2 className="text-xl">{t('resultado.titulo')}</h2>
          <p className="mt-1 font-semibold" data-testid="recorrido-total">
            {t('resultado.total', { km: plan.totalKm, tiempo: tiempo(plan.totalMinutos) })}
          </p>
          <p className="text-xs text-tinta-2">{t('resultado.aviso')}</p>

          <ol className="mt-3 flex flex-col gap-2" data-testid="recorrido-orden">
            {paradasOrdenadas.map((c, i) => {
              const tr = tramoDe.get(c.id);
              const why = reordenado ? null : motivo(c, i);
              return (
                <li
                  key={c.id}
                  className="flex items-center gap-3 rounded border-[1.5px] bg-superficie p-3"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-cultivo font-extrabold text-white"
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={paths.campo(c.id)} className="block truncate text-lg font-bold">
                      {c.name}
                    </Link>
                    <span className="block text-sm text-tinta-2">
                      {i === 0 && !inicioUsado
                        ? t('resultado.primero')
                        : tr
                          ? t('resultado.tramo', { km: tr.km, tiempo: tiempo(tr.minutos) })
                          : ''}
                    </span>
                    {why && <span className="block text-sm">{why}</span>}
                  </div>
                  <div className="flex shrink-0 flex-col">
                    <button
                      type="button"
                      aria-label={t('resultado.subir', { nombre: c.name })}
                      disabled={i === 0}
                      onClick={() => mover(i, -1)}
                      className="flex size-11 items-center justify-center rounded border disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={t('resultado.bajar', { nombre: c.name })}
                      disabled={i === paradasOrdenadas.length - 1}
                      onClick={() => mover(i, 1)}
                      className="flex size-11 items-center justify-center rounded border disabled:opacity-30"
                    >
                      ↓
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>

          {reordenado && (
            <p className="mt-2 text-sm">
              {t('resultado.reordenado')}{' '}
              <button type="button" className="underline" onClick={() => setOrden(sugerido)}>
                {t('resultado.volver')}
              </button>
            </p>
          )}

          <div className="mt-4">
            <RecorridoMap
              paradas={paradasOrdenadas.map((c) => ({
                id: c.id,
                name: c.name,
                lat: c.lat,
                lng: c.lng,
              }))}
              inicio={inicioUsado}
            />
          </div>
          {gmaps && (
            <a
              href={gmaps}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="recorrido-gmaps"
              className="mt-4 flex min-h-14 items-center justify-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
            >
              {t('resultado.googleMaps')}
            </a>
          )}
        </section>
      )}
    </main>
  );
}
