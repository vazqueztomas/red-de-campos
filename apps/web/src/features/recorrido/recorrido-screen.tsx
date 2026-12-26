'use client';

import {
  type EnlaceFn,
  enlaceDesdePares,
  enlaceEstimado,
  linkGoogleMaps,
  type Motivo,
  medirOrden,
  type Parada,
  type Plan,
  type Punto,
  planificarRecorrido,
  type RecorridoCampoDto,
  type RecorridoDatosDto,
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

/** Días desde la última lluvia cargada (fechas AR, UTC−3); null si no hay dato. */
function haceDiasDesde(ultima: string | null, now: Date): number | null {
  if (!ultima) return null;
  const hoy = new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
  return Math.max(
    0,
    Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${ultima}T00:00:00Z`)) / DAY_MS),
  );
}

function aParada(c: RecorridoCampoDto, now: Date, mm3d: number | null = null): Parada {
  return {
    pronosticoMm: mm3d,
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
  const [calculando, setCalculando] = useState(false);
  const [datos, setDatos] = useState<RecorridoDatosDto | null>(null);
  const [rutasFallaron, setRutasFallaron] = useState(false);
  const [motivos, setMotivos] = useState<Record<string, Motivo>>({});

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
    setCalculando(true);
    // Distancias por camino y pronóstico los calcula el servidor; si falla, se estima en línea recta.
    let d: RecorridoDatosDto | null = null;
    try {
      d = await api<RecorridoDatosDto>('/me/recorrido/datos', {
        query: {
          ids: [...elegidos].join(','),
          lat: inicio?.lat,
          lng: inicio?.lng,
        },
      });
    } catch {
      d = null;
    }
    const mm3d = new Map((d?.pronostico ?? []).map((x) => [x.campoId, x.mm3d]));
    const paradas = items
      .filter((c) => elegidos.has(c.id))
      .map((c) => aParada(c, clock, mm3d.get(c.id) ?? null));
    const plan = planificarRecorrido(paradas, {
      inicio,
      mojadoMm: MOJADO_MM,
      enlace: d ? enlaceDesdePares(d.pares) : enlaceEstimado,
    });
    setDatos(d);
    setRutasFallaron(d === null);
    setMotivos(plan.motivos);
    setInicioUsado(inicio);
    setOrden(plan.orden);
    setSugerido(plan.orden);
    setCalculando(false);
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
  const enlace: EnlaceFn = useMemo(
    () => (datos ? enlaceDesdePares(datos.pares) : enlaceEstimado),
    [datos],
  );
  const pronosticoDe = useMemo(
    () => new Map((datos?.pronostico ?? []).map((x) => [x.campoId, x])),
    [datos],
  );
  const plan: Omit<Plan, 'motivos'> | null = useMemo(
    () =>
      orden
        ? medirOrden(
            paradasOrdenadas.map((c) => aParada(c, clock)),
            inicioUsado,
            enlace,
          )
        : null,
    [orden, paradasOrdenadas, inicioUsado, clock, enlace],
  );
  // Sin punto de salida, el primer tramo no es un viaje (0 km): no cuenta.
  const hayEstimados =
    plan?.tramos.slice(inicioUsado ? 0 : 1).some((x) => x.fuente === 'estimado') ?? false;
  const tramoDe = new Map(plan?.tramos.map((x) => [x.id, x]) ?? []);
  const reordenado = orden && sugerido && orden.join() !== sugerido.join();
  const gmaps = plan ? linkGoogleMaps(paradasOrdenadas, inicioUsado) : null;

  const tiempo = (min: number) =>
    min >= 60
      ? t('tiempo.horas', { h: Math.floor(min / 60), m: min % 60 })
      : t('tiempo.min', { m: min });

  function motivo(c: RecorridoCampoDto): string | null {
    const m = motivos[c.id];
    if (m === 'vence') {
      return t('motivo.vence', { days: venceEnDias(c.expiresAt, clock) ?? 0 });
    }
    if (m === 'mojado') return t('motivo.mojado', { mm: c.lluviaMm ?? 0 });
    if (m === 'antes_de_llover') {
      return t('motivo.antesDeLlover', { mm: pronosticoDe.get(c.id)?.mm3d ?? 0 });
    }
    return null;
  }

  const haceDias = (u: string | null) => haceDiasDesde(u, clock);

  /** Lista de por qué cada campo va en su lugar (en palabras simples). */
  function razones(c: RecorridoCampoDto, i: number, km: number, conMotivo: boolean): string[] {
    const out: string[] = [];
    const m = conMotivo ? motivo(c) : null;
    if (m) out.push(m);
    if (c.lluviaMm !== null) {
      const hace = haceDias(c.ultimaLluvia);
      out.push(
        hace === null
          ? t('razon.llovio', { mm: c.lluviaMm })
          : t('razon.llovioHace', { mm: c.lluviaMm, hace }),
      );
    } else {
      out.push(t('sinLluvia', { dias }));
    }
    const mm3d = pronosticoDe.get(c.id)?.mm3d;
    if (mm3d != null) {
      out.push(mm3d > 0 ? t('razon.preveLluvia', { mm: mm3d }) : t('razon.sinLluviaPrevista'));
    }
    const dv = venceEnDias(c.expiresAt, clock);
    if (dv !== null && dv <= 7 && motivos[c.id] !== 'vence') out.push(t('vence', { days: dv }));
    if (i === 0 && !inicioUsado) out.push(t('razon.empieza'));
    else if (km > 0) out.push(t(i === 0 ? 'razon.desdeSalida' : 'razon.delAnterior', { km }));
    return out;
  }

  return (
    <main className="mx-auto max-w-2xl p-4 pb-28">
      <Link href={paths.home()} className="text-sm text-cultivo underline">
        {tc('nav.home')}
      </Link>
      <h1 className="mt-1 text-2xl leading-tight">{t('title')}</h1>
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

          <section className="mt-6 rounded border-[1.5px] bg-superficie p-4">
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

          <div className="fixed inset-x-0 bottom-[var(--barra-h,0px)] z-40 border-t-[1.5px] bg-superficie p-3">
            <button
              type="button"
              data-testid="armar-recorrido"
              onClick={() => void armar()}
              disabled={calculando}
              className="mx-auto flex min-h-14 w-full max-w-2xl items-center justify-center rounded bg-cultivo px-4 text-lg font-bold text-white disabled:opacity-50"
            >
              {calculando ? t('calculando') : t('armar')}
            </button>
          </div>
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
            {t(hayEstimados ? 'resultado.totalEstimado' : 'resultado.total', {
              km: plan.totalKm,
              tiempo: tiempo(plan.totalMinutos),
            })}
          </p>
          <p className="text-xs text-tinta-2">{t('resultado.aviso')}</p>
          {rutasFallaron && (
            <p role="status" className="mt-1 text-sm text-peligro">
              {t('resultado.rutasFallaron')}
            </p>
          )}

          <ol className="mt-3 flex flex-col gap-2" data-testid="recorrido-orden">
            {paradasOrdenadas.map((c, i) => {
              const tr = tramoDe.get(c.id);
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
                          ? `${t('resultado.tramo', { km: tr.km, tiempo: tiempo(tr.minutos) })} · ${t(`resultado.fuente.${tr.fuente}`)}`
                          : ''}
                    </span>
                    <ul
                      className="mt-1 list-disc pl-5 text-sm text-tinta-2"
                      data-testid="parada-razones"
                    >
                      {razones(c, i, tr?.km ?? 0, !reordenado).map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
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
          <div
            className="mt-4 rounded border p-3 text-xs text-tinta-2"
            data-testid="recorrido-fuentes"
          >
            <p className="font-semibold">{t('fuentes.titulo')}</p>
            <ul className="mt-1 list-disc pl-4">
              <li>
                {hayEstimados
                  ? t('fuentes.distanciasEstimadas')
                  : t('fuentes.distancias', { proveedor: datos?.rutasProveedor ?? '' })}
              </li>
              <li>{t('fuentes.lluviaReciente', { dias })}</li>
              <li>
                {datos?.pronosticoFuente ? (
                  <>
                    {t('fuentes.pronostico', {
                      nombre: datos.pronosticoFuente.nombre,
                      licencia: datos.pronosticoFuente.licencia,
                    })}{' '}
                    <a
                      href={datos.pronosticoFuente.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {datos.pronosticoFuente.url}
                    </a>
                  </>
                ) : (
                  t('fuentes.sinPronostico')
                )}
              </li>
            </ul>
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
