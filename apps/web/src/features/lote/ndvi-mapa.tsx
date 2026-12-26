'use client';

import {
  NDVI_COLORES,
  type NdviCeldas,
  type NdviMapaOut,
  type NdviNivel,
} from '@campos/shared/ndvi';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Mapa } from '@/components/map';
import { api } from '@/lib/api';

const SOURCE = 'ndvi-celdas';
const NIVELES: NdviNivel[] = ['suelo', 'bajo', 'medio', 'alto'];

const fmtFecha = (f: string) =>
  new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${f}T00:00:00Z`),
  );
const fmtNdvi = (n: number) => n.toFixed(2).replace('.', ',');

/** Expresión `interpolate` de MapLibre con la escala de color compartida. */
export function colorExpresion(): unknown[] {
  return ['interpolate', ['linear'], ['get', 'ndvi'], ...NDVI_COLORES.flat()];
}

/** Gradiente CSS de la leyenda (misma escala que el mapa, de 0 a 1). */
export function gradienteLeyenda(): string {
  const stops = NDVI_COLORES.map(([v, c]) => `${c} ${Math.round(v * 100)}%`);
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

function limites(celdas: NdviCeldas): [[number, number], [number, number]] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const f of celdas.features) {
    for (const [x, y] of f.geometry.coordinates[0] ?? []) {
      minX = Math.min(minX, x!);
      maxX = Math.max(maxX, x!);
      minY = Math.min(minY, y!);
      maxY = Math.max(maxY, y!);
    }
  }
  return Number.isFinite(minX)
    ? [
        [minX, minY],
        [maxX, maxY],
      ]
    : null;
}

/** Mapa del lote pintado por NDVI: cada celda de 10 m con su color, para ver manchones. */
export function MapaIndiceVerde({ loteId }: { loteId: string }) {
  const t = useTranslations('lote.ficha.ndvi.mapa');
  const [data, setData] = useState<NdviMapaOut | null>(null);
  const [fecha, setFecha] = useState<string | undefined>();
  const [error, setError] = useState(false);
  const [cargando, setCargando] = useState(true);
  const mapRef = useRef<MapLibreMap | null>(null);
  const ajustado = useRef(false);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    const q = fecha ? `?fecha=${fecha}` : '';
    api<NdviMapaOut>(`/lotes/${loteId}/ndvi/mapa${q}`)
      .then((r) => {
        if (!vivo) return;
        setData(r);
        setError(false);
      })
      .catch(() => vivo && setError(true))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [loteId, fecha]);

  const pintar = useCallback((map: MapLibreMap, celdas: NdviCeldas) => {
    const src = map.getSource(SOURCE) as GeoJSONSource | undefined;
    if (src) src.setData(celdas as never);
    if (!ajustado.current) {
      const b = limites(celdas);
      if (b) {
        map.fitBounds(b, { padding: 24, animate: false, maxZoom: 18 });
        ajustado.current = true;
      }
    }
  }, []);

  const onReady = useCallback(
    (map: MapLibreMap) => {
      mapRef.current = map;
      map.addSource(SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: `${SOURCE}-fill`,
        type: 'fill',
        source: SOURCE,
        paint: { 'fill-color': colorExpresion() as never, 'fill-opacity': 0.8 },
      });
      if (data) pintar(map, data.celdas);
    },
    [data, pintar],
  );

  useEffect(() => {
    if (data && mapRef.current) pintar(mapRef.current, data.celdas);
  }, [data, pintar]);

  if (error && !data) return null;
  if (!data || data.estado !== 'ok' || data.celdas.features.length === 0) return null;

  return (
    <div className="space-y-2" data-testid="ndvi-mapa">
      <h3 className="font-medium">{t('titulo')}</h3>
      <p className="text-sm text-tinta-2">{t('explicacion')}</p>
      {data.fechas.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          {t('imagen')}
          <select
            className="rounded border border-tinta-2/40 bg-transparent px-2 py-1"
            value={data.fecha ?? ''}
            onChange={(e) => setFecha(e.target.value)}
            data-testid="ndvi-mapa-fecha"
          >
            {data.fechas.map((f) => (
              <option key={f} value={f}>
                {fmtFecha(f)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className={cargando ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
        <Mapa className="h-72 w-full overflow-hidden rounded-lg" onReady={onReady} />
      </div>
      <div data-testid="ndvi-leyenda" className="space-y-1">
        <div className="h-2.5 w-full max-w-xs rounded" style={{ background: gradienteLeyenda() }} />
        <div className="flex max-w-xs justify-between text-xs text-tinta-2">
          <span>{fmtNdvi(0)}</span>
          <span>{fmtNdvi(0.4)}</span>
          <span>{fmtNdvi(0.8)}+</span>
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="ndvi-distribucion">
        {NIVELES.map((n) => (
          <li key={n}>
            <span className="font-medium">{String(data.distribucion[n]).replace('.', ',')}%</span>{' '}
            <span className="text-tinta-2">{t(`nivel.${n}`)}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-tinta-2">
        {t('pie', { lado: data.ladoM, pct: Math.round(data.validoPct) })}
        {data.ndvi != null && ` ${t('promedio', { ndvi: fmtNdvi(data.ndvi) })}`}
      </p>
    </div>
  );
}
