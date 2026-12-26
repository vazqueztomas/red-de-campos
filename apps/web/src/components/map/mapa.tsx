'use client';

import type { IControl, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { MAP_ENV } from '@/lib/config';
import { attributionFor, refreshAttribution } from './attribution';
import { type MapProviders, type RasterProvider, resolveMapProviders } from './providers';

export const SATELITE_LAYER = 'satelite';
/** Prefijo de las capas de rutas y nombres que se prenden junto con el satélite. */
export const SATELITE_OVERLAY_PREFIX = 'satelite-ref-';

/**
 * URL del worker de MapLibre (copiado a `public/` por `scripts/copy-maplibre-worker.mjs`).
 * Sin esto MapLibre 6 lo busca al lado de su chunk, no lo encuentra y no dibuja capas GeoJSON.
 */
export function maplibreWorkerUrl(version = maplibregl.getVersion()) {
  return `/maplibre/maplibre-gl-worker.mjs?v=${encodeURIComponent(version)}`;
}

function ensureWorkerUrl() {
  if (!maplibregl.getWorkerUrl()) maplibregl.setWorkerUrl(maplibreWorkerUrl());
}

function rasterSource(p: RasterProvider) {
  return {
    type: 'raster' as const,
    tiles: p.tiles,
    tileSize: p.tileSize,
    maxzoom: p.maxzoom,
    attribution: attributionFor(p),
  };
}

/**
 * Estilo raster mínimo con el proveedor configurado por env (ver `providers.ts`). La capa
 * satelital arranca oculta: MapLibre no baja teselas de una fuente sin capas visibles, así que
 * no gasta datos hasta que el usuario la activa.
 */
export function buildBaseStyle(
  providers: MapProviders = resolveMapProviders(MAP_ENV),
): StyleSpecification {
  return {
    version: 8,
    sources: {
      base: rasterSource(providers.base),
      satelite: rasterSource(providers.satellite),
      ...Object.fromEntries(
        providers.satelliteOverlays.map((o, i) => [
          `${SATELITE_OVERLAY_PREFIX}${i}`,
          rasterSource(o),
        ]),
      ),
    },
    layers: [
      { id: 'base', type: 'raster', source: 'base' },
      { id: SATELITE_LAYER, type: 'raster', source: 'satelite', layout: { visibility: 'none' } },
      // Rutas y nombres encima del satélite. Sin fundido: no se ven "apagadas" al mover el mapa.
      ...providers.satelliteOverlays.map((_, i) => ({
        id: `${SATELITE_OVERLAY_PREFIX}${i}`,
        type: 'raster' as const,
        source: `${SATELITE_OVERLAY_PREFIX}${i}`,
        layout: { visibility: 'none' as const },
        paint: { 'raster-fade-duration': 0 },
      })),
    ],
  };
}

/** Selector "Mapa | Satélite" que alterna la capa satelital. */
class SateliteControl implements IControl {
  private container?: HTMLDivElement;
  constructor(private labels: { satelite: string; mapa: string }) {}

  onAdd(map: MapLibreMap) {
    const div = document.createElement('div');
    div.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    div.classList.add('mapa-ctrl-segmentado');
    div.setAttribute('role', 'group');
    // Dos opciones siempre visibles ("Mapa" | "Satélite"): la activa va resaltada y la otra es
    // la forma de volver, sin tener que adivinar qué hace un solo botón que cambia de texto.
    const mkBtn = (label: string, satelite: boolean) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mapa-ctrl-texto';
      btn.textContent = label;
      btn.addEventListener('click', () => set(satelite));
      return btn;
    };
    const btnMapa = mkBtn(this.labels.mapa, false);
    const btnSat = mkBtn(this.labels.satelite, true);
    const render = (on: boolean) => {
      btnMapa.setAttribute('aria-pressed', String(!on));
      btnSat.setAttribute('aria-pressed', String(on));
    };
    const set = (on: boolean) => {
      if (!map.getLayer(SATELITE_LAYER)) return;
      const vis = on ? 'visible' : 'none';
      map.setLayoutProperty(SATELITE_LAYER, 'visibility', vis);
      for (const l of map.getStyle().layers) {
        if (l.id.startsWith(SATELITE_OVERLAY_PREFIX))
          map.setLayoutProperty(l.id, 'visibility', vis);
      }
      render(on);
    };
    render(false);
    div.append(btnMapa, btnSat);
    this.container = div;
    return div;
  }

  onRemove() {
    this.container?.remove();
  }
}

export const PANTALLA_COMPLETA_CLASS = 'mapa-pantalla-completa';

/**
 * Botón de pantalla completa. No usa la Fullscreen API (iOS Safari no la admite fuera de video):
 * el contenedor del mapa pasa a `position: fixed` sobre toda la pantalla. Se sale con el mismo
 * botón o con Escape.
 */
class PantallaCompletaControl implements IControl {
  private container?: HTMLDivElement;
  private cleanup?: () => void;
  constructor(private labels: { entrar: string; salir: string }) {}

  onAdd(map: MapLibreMap) {
    const mapEl = map.getContainer();
    const div = document.createElement('div');
    div.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mapa-ctrl-pantalla';
    const render = (on: boolean) => {
      const label = on ? this.labels.salir : this.labels.entrar;
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-pressed', String(on));
    };
    const set = (on: boolean) => {
      mapEl.classList.toggle(PANTALLA_COMPLETA_CLASS, on);
      document.documentElement.classList.toggle('mapa-sin-scroll', on);
      render(on);
      map.resize();
    };
    const toggle = () => set(!mapEl.classList.contains(PANTALLA_COMPLETA_CLASS));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mapEl.classList.contains(PANTALLA_COMPLETA_CLASS)) set(false);
    };
    render(false);
    btn.addEventListener('click', toggle);
    document.addEventListener('keydown', onKey);
    this.cleanup = () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('mapa-sin-scroll');
    };
    div.appendChild(btn);
    this.container = div;
    return div;
  }

  onRemove() {
    this.cleanup?.();
    this.container?.remove();
  }
}

export interface MapaProps {
  /** [lng, lat] */
  center?: [number, number];
  zoom?: number;
  className?: string;
  /** Recibe la instancia ya cargada para agregar capas, marcadores o dibujo. */
  onReady?: (map: MapLibreMap) => void;
  onClick?: (lngLat: { lng: number; lat: number }) => void;
  /** Muestra el botón para alternar la vista satelital. Default: sí. */
  sateliteToggle?: boolean;
  /** Muestra el botón para ver el mapa en pantalla completa. Default: sí. */
  pantallaCompleta?: boolean;
}

// Centro por defecto: Pergamino (zona del seed).
const DEFAULT_CENTER: [number, number] = [-60.57, -33.89];

export function Mapa({
  center = DEFAULT_CENTER,
  zoom = 6,
  className = 'h-80 w-full',
  onReady,
  onClick,
  sateliteToggle = true,
  pantallaCompleta = true,
}: MapaProps) {
  const t = useTranslations('common');
  const container = useRef<HTMLDivElement>(null);
  const onReadyRef = useRef(onReady);
  const onClickRef = useRef(onClick);
  onReadyRef.current = onReady;
  onClickRef.current = onClick;

  // biome-ignore lint/correctness/useExhaustiveDependencies: el mapa se crea una sola vez
  useEffect(() => {
    if (!container.current) return;
    ensureWorkerUrl();
    const providers = resolveMapProviders(MAP_ENV);
    const map = new maplibregl.Map({
      container: container.current,
      style: buildBaseStyle(providers),
      center,
      zoom,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    if (pantallaCompleta) {
      map.addControl(
        new PantallaCompletaControl({
          entrar: t('map.pantallaCompleta'),
          salir: t('map.salirPantallaCompleta'),
        }),
        'top-right',
      );
    }
    if (sateliteToggle) {
      map.addControl(
        new SateliteControl({ satelite: t('map.satelite'), mapa: t('map.mapa') }),
        'top-left',
      );
    }
    void refreshAttribution(providers.base);
    void refreshAttribution(providers.satellite);
    map.on('load', () => onReadyRef.current?.(map));
    map.on('click', (e: maplibregl.MapMouseEvent) =>
      onClickRef.current?.({ lng: e.lngLat.lng, lat: e.lngLat.lat }),
    );
    return () => map.remove();
  }, []);

  return (
    <div
      ref={container}
      className={className}
      role="application"
      aria-label={t('map.label')}
      data-testid="mapa"
    />
  );
}
