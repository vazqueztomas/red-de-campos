import { describirCapacidadUso } from '@campos/shared/suelo-referencia';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  componentesDe,
  INTA_BA_50K,
  upsertUnidades,
} from '../../src/modules/suelo-referencia/load';
import { addMember, createCampo, createUser, inject, loginAs } from '../factories';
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
});

const square = (lng0: number, lat0: number, lng1: number, lat1: number) => ({
  type: 'Polygon',
  coordinates: [
    [
      [lng0, lat0],
      [lng1, lat0],
      [lng1, lat1],
      [lng0, lat1],
      [lng0, lat0],
    ],
  ],
});

/** Dos unidades que parten la zona del campo de prueba (Pergamino, -33.89 / -60.57) en este-oeste. */
async function cargarCarta() {
  await upsertUnidades(app.db, INTA_BA_50K, [
    {
      properties: {
        OBJECTID_1: 1,
        SIMBC: 'AD2x',
        Nombre_UC: 'Consociacion Arroyo Dulce 2x',
        TIPO: 'Consociacion',
        SERIE1: 'Arroyo Dulce',
        PORC1: 75,
        SERIE2: 'Pergamino',
        PORC2: 25,
        POSIC1: 'Loma',
        CAP_USO: 'IIIe',
        taxo_ppal: 'Argiudol tipico',
      },
      geometry: square(-60.7, -34.0, -60.57, -33.8),
    },
    {
      properties: { OBJECTID_1: 2, SIMBC: 'Co2', CAP_USO: 'VIIws', SERIE1: 'Complejo', PORC1: 100 },
      geometry: square(-60.57, -34.0, -60.4, -33.8),
    },
  ]);
}

const get = (cookie: string, id: string) =>
  inject(app, { method: 'GET', url: `/v1/campos/${id}/suelo-referencia`, cookie });

describe('GET /campos/:id/suelo-referencia', () => {
  it('con acceso: la unidad en la ubicación real', async () => {
    await cargarCarta();
    const owner = await createUser(app);
    const campo = await createCampo(app, owner, { location: { lat: -33.89, lng: -60.6 } });
    const res = await get(await loginAs(app, owner), campo.id);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      alcance: 'campo',
      disponible: true,
      fuente: { licencia: 'CC BY 4.0', escala: '1:50.000' },
      unidades: [
        {
          simbolo: 'AD2x',
          capacidadUso: 'IIIe',
          componentes: [
            {
              serie: 'Arroyo Dulce',
              porcentaje: 75,
              posicion: 'Loma',
              taxonomia: 'Argiudol tipico',
            },
            { serie: 'Pergamino', porcentaje: 25 },
          ],
        },
      ],
    });

    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    expect((await get(await loginAs(app, lector), campo.id)).json().alcance).toBe('campo');
  });

  it('sin acceso: solo la composición de la zona (3 km del punto público)', async () => {
    await cargarCarta();
    const owner = await createUser(app);
    // Punto público fijo: rng 0 → 1005 m al norte del punto real.
    const campo = await createCampo(
      app,
      owner,
      { location: { lat: -33.89, lng: -60.57 } },
      () => 0,
    );
    const otro = await createUser(app);
    const r = (await get(await loginAs(app, otro), campo.id)).json();
    expect(r.alcance).toBe('zona');
    expect(r.unidades.map((u: { simbolo: string }) => u.simbolo).sort()).toEqual(['AD2x', 'Co2']);
    const total = r.unidades.reduce(
      (a: number, u: { porcentajeZona: number }) => a + u.porcentajeZona,
      0,
    );
    expect(total).toBeGreaterThanOrEqual(99);
    expect(total).toBeLessThanOrEqual(101);
  });

  it('fuera de la carta: disponible=false; oculto sin acceso: 404; sin sesión: 401', async () => {
    await cargarCarta();
    const owner = await createUser(app);
    const lejos = await createCampo(app, owner, { location: { lat: -37.3, lng: -59.1 } });
    const cookie = await loginAs(app, owner);
    expect((await get(cookie, lejos.id)).json()).toMatchObject({ disponible: false, unidades: [] });

    await inject(app, {
      method: 'PATCH',
      url: `/v1/campos/${lejos.id}`,
      payload: { hidden: true },
      cookie,
    });
    const otro = await createUser(app);
    expect((await get(await loginAs(app, otro), lejos.id)).statusCode).toBe(404);
    expect(
      (await inject(app, { method: 'GET', url: `/v1/campos/${lejos.id}/suelo-referencia` }))
        .statusCode,
    ).toBe(401);
  });

  it('recargar la carta no duplica unidades', async () => {
    await cargarCarta();
    await cargarCarta();
    const { rows } = await app.db.execute<{ n: number }>(
      // biome-ignore lint/suspicious/noExplicitAny: consulta directa de conteo
      (await import('drizzle-orm')).sql`SELECT count(*)::int AS n FROM suelo_unidades` as any,
    );
    expect(rows[0].n).toBe(2);
  });
});

describe('carta del INTA', () => {
  it('arma los componentes desde SERIE/PORC/FASE/POSIC/taxo', () => {
    expect(
      componentesDe({
        SERIE1: 'Junin',
        PORC1: 80,
        FASE1: 'erosionada',
        SERIE2: null,
        PORC2: 0,
        taxo_ppal: 'Hapludol tipico',
      }),
    ).toEqual([
      {
        serie: 'Junin',
        porcentaje: 80,
        fase: 'erosionada',
        posicion: null,
        taxonomia: 'Hapludol tipico',
      },
    ]);
  });

  it('explica la capacidad de uso', () => {
    expect(describirCapacidadUso('IIIe')).toBe(
      'Limitaciones moderadas para cultivos (por erosión)',
    );
    expect(describirCapacidadUso('VIIws')).toContain('por exceso de agua y limitaciones del suelo');
    expect(describirCapacidadUso('I-3')).toBe('Sin limitaciones importantes para cultivos');
    expect(describirCapacidadUso('??')).toBeNull();
  });
});
