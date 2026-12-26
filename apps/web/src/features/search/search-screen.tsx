'use client';

import type { PublicCampo } from '@campos/shared/campos';
import type { AdminAreaDto, CountryDto } from '@campos/shared/geo';
import type { SearchResponse } from '@campos/shared/search';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Icono } from '@/components/ui/lote';
import { api } from '@/lib/api';
import { paths } from '@/lib/routes';
import { SearchMap } from './search-map';
import { useDebounced } from './use-debounced';

type View = 'list' | 'map';
interface Coords {
  lat: number;
  lng: number;
}

function useAreas(country: string, level: 1 | 2, parent?: string) {
  const [items, setItems] = useState<AdminAreaDto[]>([]);
  const enabled = Boolean(country) && (level === 1 || Boolean(parent));
  useEffect(() => {
    if (!enabled) {
      setItems([]);
      return;
    }
    let cancelled = false;
    api<{ items: AdminAreaDto[] }>('/admin-areas', { query: { country, level, parent } })
      .then((r) => !cancelled && setItems(r.items))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [enabled, country, level, parent]);
  return items;
}

function ResultCard({ campo }: { campo: PublicCampo }) {
  const t = useTranslations('search');
  return (
    <li className="rounded-sm border-[1.5px] border-linea bg-tarjeta p-3">
      <Link
        href={paths.campo(campo.id)}
        aria-label={t('results.open', { name: campo.name })}
        className="flex min-h-12 items-center gap-3"
      >
        <span className="flex text-cultivo">
          <Icono nombre="visitas" className="size-[22px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{campo.name}</span>
          <span className="block text-sm text-tinta-2">
            {[campo.localidad, campo.area2?.name, campo.area1?.name].filter(Boolean).join(', ')}
          </span>
          <span className="mt-1 block text-xs text-tinta-2">
            {t('results.superficie', { rango: campo.superficieRango })}
            {campo.distanciaKmAprox !== undefined &&
              ` · ${t('results.distance', { km: campo.distanciaKmAprox })}`}
          </span>
        </span>
        <span className="flex text-tinta-2">
          <Icono nombre="flecha" className="size-[18px]" />
        </span>
      </Link>
    </li>
  );
}

export function SearchScreen() {
  const t = useTranslations('search');
  const tc = useTranslations('common');
  const params = useSearchParams();

  const [q, setQ] = useState(params?.get('q') ?? '');
  const debouncedQ = useDebounced(q);
  const [country, setCountry] = useState('');
  const [area1Id, setArea1Id] = useState('');
  const [area2Id, setArea2Id] = useState('');
  const [coords, setCoords] = useState<Coords | null>(null);
  const [geoError, setGeoError] = useState<'unsupported' | 'denied' | null>(null);
  const [view, setView] = useState<View>('list');

  const [items, setItems] = useState<PublicCampo[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [countries, setCountries] = useState<CountryDto[]>([]);
  useEffect(() => {
    let cancelled = false;
    api<{ items: CountryDto[] }>('/countries')
      .then((r) => {
        if (cancelled) return;
        setCountries(r.items);
        setCountry((c) => c || (r.items.find((x) => x.code === 'AR') ?? r.items[0])?.code || '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const provincias = useAreas(country, 1);
  const partidos = useAreas(country, 2, area1Id || undefined);

  const baseQuery = useCallback(
    (offset: number) => ({
      q: debouncedQ.trim() || undefined,
      lat: coords?.lat,
      lng: coords?.lng,
      area1Id: area1Id || undefined,
      area2Id: area2Id || undefined,
      offset,
    }),
    [debouncedQ, coords, area1Id, area2Id],
  );

  // Búsqueda nueva: reemplaza los resultados. Se cancela la anterior si cambian los filtros.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` fuerza el reintento
  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(false);
    api<SearchResponse>('/search/campos', { query: baseQuery(0), signal: ctrl.signal })
      .then((r) => {
        setItems(r.items);
        setHasMore(r.hasMore);
        setLoading(false);
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setError(true);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [baseQuery, attempt]);

  async function loadMore() {
    setLoading(true);
    try {
      const r = await api<SearchResponse>('/search/campos', {
        query: baseQuery(items.length),
      });
      setItems((prev) => [...prev, ...r.items]);
      setHasMore(r.hasMore);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  function nearMe() {
    if (!('geolocation' in navigator)) {
      setGeoError('unsupported');
      return;
    }
    setGeoError(null);
    // La ubicación solo vive en memoria durante esta pantalla: no se guarda en ningún lado.
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setGeoError('denied'),
      { maximumAge: 60_000, timeout: 10_000 },
    );
  }

  const empty = !loading && !error && items.length === 0;

  return (
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="text-2xl leading-tight">{t('title')}</h1>

      <div className="mt-3 flex gap-2">
        <label className="flex-1 text-sm">
          <span className="block">{t('input.label')}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('input.placeholder')}
            className="mt-1 w-full min-h-12 rounded-sm border-[1.5px] border-linea bg-superficie px-3 py-2"
          />
        </label>
        <button
          type="button"
          onClick={nearMe}
          className="self-end inline-flex min-h-12 items-center justify-center rounded-sm border-[1.5px] border-linea bg-superficie px-4 py-2 font-semibold text-sm"
        >
          {t('nearMe.button')}
        </button>
      </div>
      {coords && (
        <p className="mt-2 text-sm" data-testid="near-active">
          {t('nearMe.active')}{' '}
          <button type="button" className="underline" onClick={() => setCoords(null)}>
            {t('nearMe.clear')}
          </button>
        </p>
      )}
      {geoError && (
        <p role="alert" className="mt-2 text-sm text-peligro">
          {t(`nearMe.${geoError}`)}
        </p>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 rounded-sm border-[1.5px] border-linea bg-tarjeta p-3 text-sm sm:grid-cols-3">
        <label>
          {t('filters.country')}
          <select
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setArea1Id('');
              setArea2Id('');
            }}
            className="mt-1 w-full min-h-12 rounded-sm border-[1.5px] border-linea bg-superficie px-3 py-2"
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('filters.provincia')}
          <select
            value={area1Id}
            onChange={(e) => {
              setArea1Id(e.target.value);
              setArea2Id('');
            }}
            className="mt-1 w-full min-h-12 rounded-sm border-[1.5px] border-linea bg-superficie px-3 py-2"
          >
            <option value="">{t('filters.all')}</option>
            {provincias.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('filters.partido')}
          <select
            value={area2Id}
            onChange={(e) => setArea2Id(e.target.value)}
            disabled={!area1Id}
            className="mt-1 w-full min-h-12 rounded-sm border-[1.5px] border-linea bg-superficie px-3 py-2"
          >
            <option value="">{t('filters.allM')}</option>
            {partidos.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-sm" aria-live="polite">
          {loading ? t('results.loading') : t('results.count', { count: items.length })}
          {hasMore && !loading ? '+' : ''}
        </p>
        <fieldset aria-label={t('view.label')} className="flex gap-1 border-0 p-0 text-sm">
          {(['list', 'map'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`inline-flex min-h-12 items-center justify-center rounded-sm border-[1.5px] px-4 py-2 font-semibold ${view === v ? 'border-tinta bg-tinta text-fondo' : 'border-linea bg-superficie'}`}
            >
              {t(`view.${v}`)}
            </button>
          ))}
        </fieldset>
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-sm border border-peligro p-3 text-sm">
          <p className="font-medium">{t('error.title')}</p>
          <button type="button" className="mt-2 underline" onClick={() => setAttempt((n) => n + 1)}>
            {t('error.retry')}
          </button>
        </div>
      )}

      {empty && (
        <div className="mt-6 text-center" data-testid="search-empty">
          <p className="font-medium">{t('empty.title')}</p>
          <p className="text-sm text-tinta-2">{t('empty.body')}</p>
        </div>
      )}

      {!error && items.length > 0 && (
        <div className="mt-3">
          {view === 'list' ? (
            <ul className="flex flex-col gap-2" data-testid="search-results">
              {items.map((c) => (
                <ResultCard key={c.id} campo={c} />
              ))}
            </ul>
          ) : (
            <SearchMap items={items} />
          )}
          {hasMore && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadMore()}
              className="mt-3 w-full inline-flex min-h-12 items-center justify-center rounded-sm border-[1.5px] border-linea bg-superficie px-4 py-2 font-semibold text-sm"
            >
              {loading ? tc('loading') : t('results.loadMore')}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
