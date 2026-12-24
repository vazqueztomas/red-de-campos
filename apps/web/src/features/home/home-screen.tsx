'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { fmtFecha, hoyAr } from '@/features/clima/api';
import { notificacionesApi } from '@/features/notificaciones/client';
import { useOutbox } from '@/features/outbox/use-outbox';
import { api } from '@/lib/api';
import { readCachedHome, writeCachedHome } from '@/lib/offline/home-cache';
import { paths } from '@/lib/routes';
import { type Accion, primerosPasos, proximaAccion, puedeCargar } from './guia';
import { LluviaRapida } from './lluvia-rapida';
import { cargarResumenCampo, MAX_RESUMENES } from './resumen';
import { type CampoResumen, daysUntil, type HomeData, type MiCampo } from './types';

const PROFESIONALES = new Set(['muestreador', 'agronomo', 'contratista']);

const fmtMm = (mm: number) =>
  new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(mm);

function ExpiryBadge({ days }: { days: number }) {
  const t = useTranslations('home');
  return (
    <span
      data-testid="expiry-badge"
      className="rounded-md bg-aviso px-2 py-0.5 text-xs font-bold text-aviso-tinta"
    >
      {t('expires.badge', { days })}
    </span>
  );
}

function Dato({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-tinta-2">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function CampoCard({
  campo,
  resumen,
  now,
}: {
  campo: MiCampo;
  resumen: CampoResumen | undefined;
  now: Date;
}) {
  const t = useTranslations('home');
  const days = daysUntil(campo.expiresAt, now);
  const r = resumen;
  return (
    <li className="rounded border-[1.5px] bg-superficie p-3" data-testid="campo-card">
      <div className="flex items-start justify-between gap-3">
        <Link href={paths.campoCompleta(campo.id)} className="min-w-0 flex-1">
          <span className="block truncate text-lg font-bold">{campo.name}</span>
          <span className="block truncate text-sm text-tinta-2">
            {campo.localidad}
            {campo.area1 ? `, ${campo.area1.name}` : ''}
          </span>
        </Link>
        <span className="flex shrink-0 flex-col items-end gap-1 text-xs">
          <span data-testid="role">{t(`role.${campo.role}`)}</span>
          {days !== null && <ExpiryBadge days={days} />}
        </span>
      </div>
      {r && (
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm" data-testid="campo-datos">
          {r.ultimaLluvia !== null && (
            <Dato
              label={t('tarjeta.ultimaLluvia')}
              value={
                r.ultimaLluvia
                  ? t('tarjeta.ultimaLluviaValor', {
                      mm: fmtMm(r.ultimaLluvia.mm),
                      fecha: fmtFecha(r.ultimaLluvia.fecha),
                    })
                  : t('tarjeta.sinLluvias')
              }
            />
          )}
          {r.mesMm !== null && (
            <Dato
              label={r.variosPluviometros ? t('tarjeta.mesVarios') : t('tarjeta.mes')}
              value={t('tarjeta.mesValor', { mm: fmtMm(r.mesMm) })}
            />
          )}
          {r.diasDesdeLluviaFuerte !== null && (
            <Dato
              label={t('tarjeta.lluviaFuerte')}
              value={t('tarjeta.lluviaFuerteValor', { days: r.diasDesdeLluviaFuerte })}
            />
          )}
          {r.ultimoAnalisis !== null && (
            <Dato
              label={t('tarjeta.suelo')}
              value={
                r.ultimoAnalisis
                  ? t('tarjeta.sueloValor', { fecha: fmtFecha(r.ultimoAnalisis) })
                  : t('tarjeta.sinSuelo')
              }
            />
          )}
        </dl>
      )}
      {r && (r.solicitudesPendientes ?? 0) > 0 && (
        <Link
          href={paths.campoAccesos(campo.id)}
          className="mt-3 block rounded bg-aviso px-3 py-2 text-sm font-bold text-aviso-tinta"
        >
          {t('tarjeta.solicitudes', { n: r.solicitudesPendientes ?? 0 })}
        </Link>
      )}
      <div className="mt-3 flex gap-2">
        {puedeCargar(campo) && (
          <Link
            href={paths.lluviaNueva(campo.id)}
            className="inline-flex min-h-12 flex-1 items-center justify-center rounded bg-cultivo px-3 font-bold text-white"
          >
            {t('tarjeta.cargarLluvia')}
          </Link>
        )}
        <Link
          href={paths.campoCompleta(campo.id)}
          className="inline-flex min-h-12 flex-1 items-center justify-center rounded border-[1.5px] border-linea-fuerte px-3 font-semibold"
        >
          {t('tarjeta.ver')}
        </Link>
      </div>
    </li>
  );
}

function Section({
  title,
  items,
  resumenes,
  empty,
  now,
  testId,
  action,
}: {
  title: string;
  items: MiCampo[];
  resumenes: Record<string, CampoResumen>;
  empty: string;
  now: Date;
  testId: string;
  action?: React.ReactNode;
}) {
  return (
    <section className="mt-6" data-testid={testId}>
      <div className="flex items-center justify-between">
        <h2 className="text-xl">{title}</h2>
        {action}
      </div>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-tinta-2">{empty}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-3">
          {items.map((c) => (
            <CampoCard key={c.id} campo={c} resumen={resumenes[c.id]} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ProximaAccion({ accion }: { accion: Accion }) {
  const t = useTranslations('home');
  const k = accion.kind;
  const params = {
    n: 'n' in accion ? accion.n : 0,
    days: 'days' in accion ? accion.days : 0,
    campo: 'campo' in accion ? accion.campo : '',
  };
  return (
    <section
      data-testid="proxima-accion"
      data-kind={k}
      className="mt-4 rounded border-[1.5px] border-cultivo bg-superficie p-4"
    >
      <p className="text-xs font-bold uppercase tracking-wide text-cultivo">{t('accion.titulo')}</p>
      <p className="mt-1 text-xl font-bold">{t(`accion.${k}.texto`, params)}</p>
      <p className="mt-1 text-sm text-tinta-2">{t(`accion.${k}.ayuda`)}</p>
      <Link
        href={accion.href}
        className="mt-3 flex min-h-14 items-center justify-center rounded bg-cultivo px-4 text-lg font-bold text-white"
      >
        {t(`accion.${k}.cta`)}
      </Link>
    </section>
  );
}

export function HomeScreen({ now }: { now?: Date }) {
  const t = useTranslations('home');
  const tc = useTranslations('common');
  const { user } = useAuth();
  const [data, setData] = useState<HomeData | null>(null);
  const [offlineDesde, setOfflineDesde] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [clock] = useState(() => now ?? new Date());
  const outbox = useOutbox();

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await api<{ items: MiCampo[] }>('/me/campos');
      const items = res.items;
      // Primero la lista (rápido); los datos de cada campo y los avisos completan después.
      setData((d) => ({ items, resumenes: d?.resumenes ?? {}, noLeidas: d?.noLeidas ?? 0 }));
      setOfflineDesde(null);
      const [resumenes, noLeidas] = await Promise.all([
        Promise.all(items.slice(0, MAX_RESUMENES).map((c) => cargarResumenCampo(c, clock))),
        notificacionesApi
          .list({ unread: true, limit: 1 })
          .then((r) => r.unreadCount)
          .catch(() => 0),
      ]);
      const completo: HomeData = {
        items,
        resumenes: Object.fromEntries(resumenes.map((r, i) => [items[i]?.id ?? '', r])),
        noLeidas,
      };
      setData(completo);
      writeCachedHome(completo, new Date());
    } catch {
      const cache = readCachedHome<HomeData>();
      if (cache) {
        setData(cache.data);
        setOfflineDesde(cache.savedAt);
      } else {
        setError(true);
      }
    }
  }, [clock]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = data?.items ?? null;
  const resumenes = data?.resumenes ?? {};
  const propios = items?.filter((c) => c.role === 'responsable') ?? [];
  const conAcceso = items?.filter((c) => c.role !== 'responsable') ?? [];
  const escriben = useMemo(() => items?.filter(puedeCargar) ?? [], [items]);
  // Atajo "Cargar lluvia" de la app instalada: abre el inicio con `?rapida=1`.
  const [enfocarLluvia, setEnfocarLluvia] = useState(false);
  useEffect(() => {
    setEnfocarLluvia(new URLSearchParams(window.location.search).has('rapida'));
  }, []);

  const estado = useMemo(
    () => ({
      items: items ?? [],
      resumenes,
      sinEnviar: { n: outbox.length, campoId: outbox[0]?.campoId ?? null },
      hoy: hoyAr(clock),
      now: clock,
      profesional: PROFESIONALES.has(String(user?.actividad ?? '')),
    }),
    [items, resumenes, outbox, clock, user?.actividad],
  );
  const accion = items ? proximaAccion(estado) : null;
  const pasos = items ? primerosPasos(estado) : null;
  const hechos = pasos?.filter((p) => p.hecho).length ?? 0;
  const noLeidas = data?.noLeidas ?? 0;

  return (
    <main className="mx-auto max-w-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl">{t('title')}</h1>
          {user?.nombre && (
            <p className="truncate text-sm text-tinta-2">{t('saludo', { nombre: user.nombre })}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={paths.visitas()}
            data-testid="mis-visitas"
            className="inline-flex min-h-12 shrink-0 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('visitas.cta')}
          </Link>
          <Link
            href={paths.profesionales()}
            data-testid="directorio-profesionales"
            className="inline-flex min-h-12 shrink-0 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('profesionales.cta')}
          </Link>
          <Link
            href={paths.recorrido()}
            data-testid="planificar-recorrido"
            className="inline-flex min-h-12 shrink-0 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('recorrido.cta')}
          </Link>
          <Link
            href={paths.compararCampos()}
            data-testid="comparar-campos"
            className="inline-flex min-h-12 shrink-0 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('comparar.cta')}
          </Link>
          <Link
            href={paths.climaZona()}
            data-testid="lluvias-zona"
            className="inline-flex min-h-12 shrink-0 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('climaZona.cta')}
          </Link>
          <Link
            href={paths.buscar()}
            className="inline-flex min-h-12 shrink-0 items-center rounded border-[1.5px] border-linea-fuerte bg-superficie px-4 font-semibold"
          >
            {t('search.cta')}
          </Link>
        </div>
      </div>
      {error && (
        <div role="alert" className="mt-4 rounded border border-peligro p-3 text-sm">
          <p>{t('error')}</p>
          <button type="button" className="mt-2 underline" onClick={() => void load()}>
            {tc('retry')}
          </button>
        </div>
      )}
      {offlineDesde && (
        <p
          role="status"
          data-testid="aviso-offline"
          className="mt-4 rounded bg-aviso p-3 text-sm text-aviso-tinta"
        >
          {t('offline', { fecha: fmtFecha(offlineDesde.slice(0, 10)) })}
        </p>
      )}
      {!error && items === null && <p className="mt-4 text-sm">{tc('loading')}</p>}
      {accion && accion.kind !== 'cargarLluvia' && <ProximaAccion accion={accion} />}
      {items && escriben.length > 0 && (
        <LluviaRapida
          campos={escriben}
          resumenes={resumenes}
          now={clock}
          enfocar={enfocarLluvia}
          onGuardado={() => void load()}
        />
      )}
      {(noLeidas > 0 || outbox.length > 0) && (
        <section className="mt-4" data-testid="avisos" aria-label={t('avisos.titulo')}>
          <ul className="flex flex-col gap-2 text-sm">
            {noLeidas > 0 && (
              <li>
                <Link
                  href="/notificaciones"
                  className="flex min-h-12 items-center rounded border-[1.5px] bg-superficie px-3 font-semibold"
                >
                  🔔 {t('avisos.noLeidas', { n: noLeidas })}
                </Link>
              </li>
            )}
            {outbox.length > 0 && (
              <li className="flex min-h-12 items-center rounded border-[1.5px] bg-superficie px-3 font-semibold">
                {t('avisos.sinEnviar', { n: outbox.length })}
              </li>
            )}
          </ul>
        </section>
      )}
      {pasos && (
        <section
          className="mt-4 rounded border-[1.5px] bg-superficie p-4"
          data-testid="primeros-pasos"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg">{t('pasos.titulo')}</h2>
            <span className="text-sm text-tinta-2">
              {t('pasos.progreso', { hechos, total: pasos.length })}
            </span>
          </div>
          <progress
            className="mt-2 h-2 w-full"
            value={hechos}
            max={pasos.length}
            aria-label={t('pasos.titulo')}
          />
          <ul className="mt-3 flex flex-col gap-1">
            {pasos.map((p) => (
              <li key={p.id}>
                <Link
                  href={p.href}
                  data-testid={`paso-${p.id}`}
                  data-hecho={p.hecho}
                  className="flex min-h-11 items-center gap-3"
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${p.hecho ? 'border-cultivo bg-cultivo text-white' : 'border-linea-fuerte'}`}
                  >
                    {p.hecho && (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        className="size-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3 8.5l3.2 3.2L13 4.8" />
                      </svg>
                    )}
                  </span>
                  <span className="sr-only">
                    {p.hecho ? t('pasos.hecho') : t('pasos.pendiente')}:{' '}
                  </span>
                  <span className={p.hecho ? 'text-tinta-2 line-through' : 'font-semibold'}>
                    {t(`pasos.${p.id}`)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items && items.length > 0 && (
        <>
          <Section
            testId="mis-campos"
            title={t('misCampos.title')}
            items={propios}
            resumenes={resumenes}
            empty={t('misCampos.empty')}
            now={clock}
            action={
              <Link
                href="/campos/nuevo"
                className="inline-flex min-h-11 items-center font-semibold text-cultivo underline"
              >
                {t('misCampos.create')}
              </Link>
            }
          />
          <Section
            testId="campos-con-acceso"
            title={t('conAcceso.title')}
            items={conAcceso}
            resumenes={resumenes}
            empty={t('conAcceso.empty')}
            now={clock}
          />
        </>
      )}
    </main>
  );
}
