import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lotes } from '../../src/db/schema';
import type { Grilla } from '../../src/modules/ndvi/calc';
import type { RasterReader } from '../../src/modules/ndvi/cog';
import { leerNdvi, mapaNdvi, sincronizarNdvi } from '../../src/modules/ndvi/service';
import { type Escena, epsgDe, escenaDe, type StacClient } from '../../src/modules/ndvi/stac';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, resetDb } from '../helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
});

// ~100 m x 100 m cerca de Pergamino (zona UTM 20 sur)
const SQUARE = {
  type: 'Polygon',
  coordinates: [
    [
      [-60.57, -33.89],
      [-60.5688, -33.89],
      [-60.5688, -33.8891],
      [-60.57, -33.8891],
      [-60.57, -33.89],
    ],
  ],
};

function escena(fecha: string, nubes = 5): Escena {
  return {
    id: `S2_${fecha}`,
    fecha,
    nubesPct: nubes,
    epsg: 32720,
    red: `red/${fecha}`,
    nir: `nir/${fecha}`,
    scl: `scl/${fecha}`,
  };
}

/** Raster falso que cubre la caja pedida con un valor por banda (SCL a 20 m). */
function rasterFalso(valores: {
  red: number;
  nir: number;
  scl: (fecha: string) => number;
}): RasterReader {
  return {
    async leer(url, caja) {
      const [banda, fecha] = url.split('/') as [string, string];
      const res = banda === 'scl' ? 20 : 10;
      const x0 = Math.floor(caja.minX / res) * res;
      const y0 = Math.ceil(caja.maxY / res) * res;
      const width = Math.ceil((caja.maxX - x0) / res);
      const height = Math.ceil((y0 - caja.minY) / res);
      const v = banda === 'scl' ? valores.scl(fecha) : valores[banda as 'red' | 'nir'];
      const g: Grilla = { data: new Array(width * height).fill(v), width, height, x0, y0, res };
      return g;
    },
  };
}

async function setup(geom: unknown = SQUARE) {
  const owner = await createUser(app, {});
  const campo = await createCampo(app, owner, { modoLotes: true } as never);
  const cookie = await loginAs(app, owner);
  const res = await inject(app, {
    method: 'POST',
    url: `/v1/campos/${campo.id}/lotes`,
    headers: { cookie },
    payload: { name: 'Lote 1', geom },
  });
  return { owner, campo, cookie, loteId: res.json().id as string };
}

describe('sincronizarNdvi', () => {
  it('guarda un NDVI por día de imagen y descarta los días tapados', async () => {
    const { loteId } = await setup();
    const stac: StacClient = {
      buscar: async () => [escena('2026-12-20'), escena('2026-12-15'), escena('2026-12-10')],
      porId: async () => null,
    };
    const raster = rasterFalso({
      red: 1500,
      nir: 5000,
      scl: (f) => (f === '2026-12-15' ? 9 : 4),
    });
    const r = await sincronizarNdvi(app.db, loteId, new Date('2026-12-26T12:00:00Z'), {
      stac,
      raster,
    });
    expect(r).toEqual({ nuevas: 3, pendientes: 0 });
    const [row] = await app.db.select().from(lotes).where(eq(lotes.id, loteId));
    const out = await leerNdvi(app.db, { ...row!, geom: SQUARE } as never, {
      actualizando: false,
      apagado: false,
    });
    expect(out.estado).toBe('ok');
    expect(out.serie.map((p) => p.fecha)).toEqual(['2026-12-10', '2026-12-20']);
    expect(out.serie[0]!.ndvi).toBeCloseTo(0.7778, 3);
    expect(out.serie[0]!.validoPct).toBe(100);
  });

  it('no repite imágenes ya procesadas y toma la de menos nubes del mismo día', async () => {
    const { loteId } = await setup();
    let llamadas = 0;
    const raster: RasterReader = {
      leer: async (url, caja) => {
        llamadas++;
        return rasterFalso({ red: 1500, nir: 5000, scl: () => 4 }).leer(url, caja);
      },
    };
    const stac: StacClient = {
      buscar: async () => [
        { ...escena('2026-12-20', 40), id: 'A' },
        { ...escena('2026-12-20', 3), id: 'B' },
      ],
      porId: async () => null,
    };
    const now = new Date('2026-12-26T12:00:00Z');
    await sincronizarNdvi(app.db, loteId, now, { stac, raster });
    expect(llamadas).toBe(3);
    const again = await sincronizarNdvi(app.db, loteId, now, { stac, raster });
    expect(again.nuevas).toBe(0);
    expect(llamadas).toBe(3);
  });

  it('si el contorno cambia, descarta la serie vieja', async () => {
    const { loteId, cookie, campo } = await setup();
    const now = new Date('2026-12-26T12:00:00Z');
    const stac: StacClient = {
      buscar: async () => [escena('2026-12-20')],
      porId: async () => null,
    };
    const raster = rasterFalso({ red: 1500, nir: 5000, scl: () => 4 });
    await sincronizarNdvi(app.db, loteId, now, { stac, raster });
    const mover = {
      type: 'Polygon',
      coordinates: [SQUARE.coordinates[0]!.map(([x, y]) => [x! + 0.01, y!])],
    };
    const res = await inject(app, {
      method: 'PATCH',
      url: `/v1/lotes/${loteId}`,
      headers: { cookie },
      payload: { geom: mover },
    });
    expect(res.statusCode).toBe(200);
    const r = await inject(app, {
      method: 'GET',
      url: `/v1/lotes/${loteId}/ndvi`,
      headers: { cookie },
    });
    expect(r.json().serie).toEqual([]);
    expect(campo.id).toBeTruthy();
  });

  it('una lectura fallida no se guarda y se reintenta después', async () => {
    const { loteId } = await setup();
    const now = new Date('2026-12-26T12:00:00Z');
    const stac: StacClient = {
      buscar: async () => [escena('2026-12-20')],
      porId: async () => null,
    };
    const roto: RasterReader = {
      leer: async () => {
        throw new Error('red');
      },
    };
    const r1 = await sincronizarNdvi(app.db, loteId, now, { stac, raster: roto });
    expect(r1.nuevas).toBe(0);
    const ok = rasterFalso({ red: 1500, nir: 5000, scl: () => 4 });
    const r2 = await sincronizarNdvi(app.db, loteId, now, { stac, raster: ok });
    expect(r2.nuevas).toBe(1);
  });
});

describe('GET /v1/lotes/:id/ndvi', () => {
  it('lote con contorno y fuente apagada: sin datos y sin encolar', async () => {
    const { loteId, cookie } = await setup();
    const res = await inject(app, {
      method: 'GET',
      url: `/v1/lotes/${loteId}/ndvi`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ estado: 'apagado', serie: [], actualizando: false });
  });

  it('lote sin contorno', async () => {
    const owner = await createUser(app, {});
    const campo = await createCampo(app, owner, {});
    const cookie = await loginAs(app, owner);
    const lista = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/lotes`,
      headers: { cookie },
    });
    const lote =
      lista.json().lotes[0] ??
      (
        await inject(app, {
          method: 'POST',
          url: `/v1/campos/${campo.id}/lotes`,
          headers: { cookie },
          payload: { name: 'Sin contorno' },
        })
      ).json();
    const res = await inject(app, {
      method: 'GET',
      url: `/v1/lotes/${lote.id}/ndvi`,
      headers: { cookie },
    });
    expect(res.json().estado).toBe('sin_poligono');
  });

  it('exige acceso al campo', async () => {
    const { loteId } = await setup();
    const otro = await createUser(app, {});
    const cookie = await loginAs(app, otro);
    const res = await inject(app, {
      method: 'GET',
      url: `/v1/lotes/${loteId}/ndvi`,
      headers: { cookie },
    });
    expect([403, 404]).toContain(res.statusCode);
    expect(addMember).toBeDefined();
  });
});

describe('STAC', () => {
  it('lee proj:epsg y proj:code', () => {
    expect(epsgDe({ 'proj:epsg': 32720 })).toBe(32720);
    expect(epsgDe({ 'proj:code': 'EPSG:32721' })).toBe(32721);
    expect(epsgDe({})).toBeNull();
  });

  it('arma la escena con las bandas rojo, NIR y SCL', () => {
    const e = escenaDe({
      id: 'S2B_20HMH',
      properties: {
        datetime: '2026-12-20T13:55:00Z',
        'eo:cloud_cover': 12.5,
        'proj:code': 'EPSG:32720',
      },
      assets: { red: { href: 'r' }, nir: { href: 'n' }, scl: { href: 's' } },
    });
    expect(e).toMatchObject({ fecha: '2026-12-20', nubesPct: 12.5, epsg: 32720, red: 'r' });
    expect(escenaDe({ id: 'x', properties: {}, assets: {} })).toBeNull();
  });
});

describe('mapaNdvi', () => {
  it('devuelve las celdas de la imagen más nueva y la lista de fechas', async () => {
    const { loteId } = await setup();
    const now = new Date('2026-12-26T12:00:00Z');
    const stac: StacClient = {
      buscar: async () => [escena('2026-12-20'), escena('2026-12-10')],
      porId: async (id) => escena(id.replace('S2_', '')),
    };
    const raster = rasterFalso({ red: 1500, nir: 5000, scl: () => 4 });
    await sincronizarNdvi(app.db, loteId, now, { stac, raster });
    const [row] = await app.db.select().from(lotes).where(eq(lotes.id, loteId));
    const lote = { ...row!, geom: SQUARE } as never;
    const out = await mapaNdvi(app.db, lote, { apagado: false }, { stac, raster });
    expect(out.estado).toBe('ok');
    expect(out.fecha).toBe('2026-12-20');
    expect(out.fechas).toEqual(['2026-12-20', '2026-12-10']);
    expect(out.celdas.features.length).toBeGreaterThan(20);
    const f = out.celdas.features[0]!;
    expect(f.properties.ndvi).toBeCloseTo(0.7778, 3);
    const [lng, lat] = f.geometry.coordinates[0]![0]!;
    expect(lng).toBeCloseTo(-60.57, 2);
    expect(lat).toBeCloseTo(-33.89, 2);
    expect(out.distribucion.alto).toBe(100);
    const otra = await mapaNdvi(
      app.db,
      lote,
      { fecha: '2026-12-10', apagado: false },
      { stac, raster },
    );
    expect(otra.fecha).toBe('2026-12-10');
    await expect(
      mapaNdvi(app.db, lote, { fecha: '2026-01-01', apagado: false }, { stac, raster }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('GET /v1/lotes/:id/ndvi/mapa: apagado sin datos y exige acceso', async () => {
    const { loteId, cookie } = await setup();
    const res = await inject(app, {
      method: 'GET',
      url: `/v1/lotes/${loteId}/ndvi/mapa`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ estado: 'apagado', celdas: { features: [] } });
    const otro = await loginAs(app, await createUser(app, {}));
    const r2 = await inject(app, {
      method: 'GET',
      url: `/v1/lotes/${loteId}/ndvi/mapa`,
      headers: { cookie: otro },
    });
    expect([403, 404]).toContain(r2.statusCode);
  });
});
