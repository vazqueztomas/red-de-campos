import { describe, expect, it } from 'vitest';
import { attributionFor, refreshAttribution } from './attribution';
import { buildBaseStyle } from './mapa';
import {
  ARCGIS_IMAGERY,
  ARCGIS_STATIC_TILES,
  POWERED_BY_ESRI,
  resolveMapProviders,
} from './providers';

describe('resolveMapProviders', () => {
  it('sin configuración usa el fallback de desarrollo', () => {
    const p = resolveMapProviders({});
    expect(p.provider).toBe('dev');
    expect(p.base.tiles[0]).toContain('tile.openstreetmap.org');
    expect(p.satellite.tiles[0]).toContain('server.arcgisonline.com');
  });

  it('strings vacíos cuentan como ausentes', () => {
    expect(resolveMapProviders({ tilesUrl: '', arcgisApiKey: '  ' }).provider).toBe('dev');
  });

  it('con clave de ArcGIS usa Static Basemap Tiles (512 px) y World Imagery con token', () => {
    const p = resolveMapProviders({ arcgisApiKey: 'k&1' });
    expect(p.provider).toBe('arcgis');
    expect(p.base.tiles[0]).toBe(
      `${ARCGIS_STATIC_TILES}/arcgis/outdoor/static/tile/{z}/{y}/{x}?token=k%261`,
    );
    expect(p.base.tileSize).toBe(512);
    expect(p.base.attribution).toContain(POWERED_BY_ESRI);
    expect(p.satellite.tiles[0]).toBe(`${ARCGIS_IMAGERY}/tile/{z}/{y}/{x}?token=k%261`);
    expect(p.satellite.metadataUrl).toBe(`${ARCGIS_IMAGERY}?token=k%261&f=json`);
  });

  it('respeta el estilo configurado', () => {
    const p = resolveMapProviders({ arcgisApiKey: 'k', arcgisStyle: 'arcgis/streets' });
    expect(p.base.tiles[0]).toContain('/arcgis/streets/static/tile/');
  });

  it('una URL propia gana sobre ArcGIS', () => {
    const p = resolveMapProviders({
      arcgisApiKey: 'k',
      tilesUrl: 'https://t.example/{z}/{x}/{y}.png',
      tilesAttribution: 'X',
      tileSize: '512',
      satelliteUrl: 'https://s.example/{z}/{x}/{y}.jpg',
    });
    expect(p.provider).toBe('custom');
    expect(p.base).toMatchObject({ tiles: ['https://t.example/{z}/{x}/{y}.png'], tileSize: 512 });
    expect(p.satellite.tiles[0]).toBe('https://s.example/{z}/{x}/{y}.jpg');
  });
});

describe('buildBaseStyle', () => {
  it('incluye la capa satelital oculta', () => {
    const style = buildBaseStyle(resolveMapProviders({ arcgisApiKey: 'k' }));
    expect(style.layers.map((l) => l.id)).toEqual([
      'base',
      'satelite',
      'satelite-ref-0',
      'satelite-ref-1',
    ]);
    for (const l of style.layers.slice(1)) {
      expect(l).toMatchObject({ layout: { visibility: 'none' } });
    }
  });

  it('las rutas y nombres usan los servicios de referencia de Esri con token', () => {
    const p = resolveMapProviders({ arcgisApiKey: 'k' });
    expect(p.satelliteOverlays.map((o) => o.tiles[0])).toEqual([
      'https://ibasemaps-api.arcgis.com/arcgis/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}?token=k',
      'https://ibasemaps-api.arcgis.com/arcgis/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}?token=k',
    ]);
  });

  it('con satélite propio no suma capas de referencia', () => {
    const p = resolveMapProviders({ satelliteUrl: 'https://s.example/{z}/{x}/{y}.jpg' });
    expect(p.satelliteOverlays).toEqual([]);
  });
});

describe('atribución de Esri', () => {
  function memoryStorage() {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      keys: () => [...m.keys()],
    };
  }

  it('guarda copyrightText sin el token y lo usa en los mapas siguientes', async () => {
    const storage = memoryStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
    const p = resolveMapProviders({ arcgisApiKey: 'secreto' }).satellite;
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response(JSON.stringify({ copyrightText: 'Fuente <X>' }));
    }) as typeof fetch;

    await refreshAttribution(p, 1000, fetchImpl);
    expect(attributionFor(p)).toBe(`${POWERED_BY_ESRI} | Fuente &lt;X&gt;`);
    expect(storage.keys().join()).not.toContain('secreto');

    await refreshAttribution(p, 2000, fetchImpl);
    expect(calls).toBe(1);
    // biome-ignore lint/suspicious/noExplicitAny: limpieza del global de test
    delete (globalThis as any).localStorage;
  });
});
