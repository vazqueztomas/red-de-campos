import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campos, lotes } from '../../src/db/schema';
import { getLotesConCultivoActual } from '../../src/modules/lotes/queries';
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

// ~100 m x 100 m cerca de Pergamino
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
// moño: se autointersecta
const BOWTIE = {
  type: 'Polygon',
  coordinates: [
    [
      [-60.57, -33.89],
      [-60.56, -33.88],
      [-60.56, -33.89],
      [-60.57, -33.88],
      [-60.57, -33.89],
    ],
  ],
};

async function setup(modoLotes = true) {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner, { modoLotes });
  const cookie = await loginAs(app, owner);
  return { owner, campo, cookie };
}
const req = (cookie: string | null, method: string, url: string, payload?: unknown) =>
  inject(app, {
    method: method as 'GET',
    url: `/v1${url}`,
    ...(payload !== undefined ? { payload: payload as object } : {}),
    ...(cookie ? { cookie } : {}),
  });

describe('lotes', () => {
  it('crea un lote con polígono: calcula superficie y devuelve GeoJSON', async () => {
    const { campo, cookie } = await setup();
    const res = await req(cookie, 'POST', `/campos/${campo.id}/lotes`, {
      name: 'Norte',
      geom: SQUARE,
    });
    expect(res.statusCode).toBe(201);
    const j = res.json();
    expect(j.geom.type).toBe('Polygon');
    expect(j.punto).toBeNull();
    expect(j.superficieHa).toBeGreaterThan(0.5);
    expect(j.superficieHa).toBeLessThan(2);
    expect(j.isDefault).toBe(false);
  });

  it('respeta la superficie enviada aunque haya polígono', async () => {
    const { campo, cookie } = await setup();
    const res = await req(cookie, 'POST', `/campos/${campo.id}/lotes`, {
      name: 'N',
      geom: SQUARE,
      superficieHa: 42,
    });
    expect(res.json().superficieHa).toBe(42);
  });

  it('crea un lote con punto', async () => {
    const { campo, cookie } = await setup();
    const res = await req(cookie, 'POST', `/campos/${campo.id}/lotes`, {
      name: 'Sur',
      punto: { type: 'Point', coordinates: [-60.57, -33.89] },
      superficieHa: 30,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().punto).toEqual({ type: 'Point', coordinates: [-60.57, -33.89] });
    expect(res.json().geom).toBeNull();
  });

  it('400 con polígono inválido (ST_IsValid) o malformado', async () => {
    const { campo, cookie } = await setup();
    const bad = await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'X', geom: BOWTIE });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('invalid_geometry');
    const open = await req(cookie, 'POST', `/campos/${campo.id}/lotes`, {
      name: 'X',
      geom: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        ],
      },
    });
    expect(open.statusCode).toBe(400);
    expect(await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id))).toHaveLength(1);
  });

  it('409 modo_simple si modoLotes es false', async () => {
    const { campo, cookie } = await setup(false);
    const res = await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Norte' });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('modo_simple');
  });

  it('el default se renombra a "General" al crear el primer lote real', async () => {
    const { campo, cookie } = await setup();
    await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Norte' });
    await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Sur' });
    const rows = (await req(cookie, 'GET', `/campos/${campo.id}/lotes`)).json().lotes;
    expect(rows).toHaveLength(3);
    const def = rows.filter((l: { isDefault: boolean }) => l.isDefault);
    expect(def).toHaveLength(1);
    expect(def[0].name).toBe('General');
  });

  it('no renombra un default que el usuario ya renombró', async () => {
    const { campo, cookie } = await setup();
    const [def] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
    await req(cookie, 'PATCH', `/lotes/${def!.id}`, { name: 'Casco' });
    await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Norte' });
    const [after] = await app.db.select().from(lotes).where(eq(lotes.id, def!.id));
    expect(after!.name).toBe('Casco');
  });

  it('el default no se borra si es el único; sí los demás', async () => {
    const { campo, cookie } = await setup();
    const [def] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
    const r1 = await req(cookie, 'DELETE', `/lotes/${def!.id}`);
    expect(r1.statusCode).toBe(409);
    expect(r1.json().error.code).toBe('lote_default_unico');
    const created = (
      await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Norte' })
    ).json();
    expect((await req(cookie, 'DELETE', `/lotes/${created.id}`)).statusCode).toBe(204);
  });

  it('PATCH recalcula la superficie al cambiar el polígono y se puede quitar', async () => {
    const { campo, cookie } = await setup();
    const c = (
      await req(cookie, 'POST', `/campos/${campo.id}/lotes`, {
        name: 'N',
        punto: { type: 'Point', coordinates: [-60.5, -33.8] },
      })
    ).json();
    const upd = await req(cookie, 'PATCH', `/lotes/${c.id}`, { geom: SQUARE });
    expect(upd.json().superficieHa).toBeGreaterThan(0.5);
    const rm = await req(cookie, 'PATCH', `/lotes/${c.id}`, { geom: null, aptitud: 'mixto' });
    expect(rm.json().geom).toBeNull();
    expect(rm.json().aptitud).toBe('mixto');
    expect((await req(cookie, 'PATCH', `/lotes/${c.id}`, { geom: BOWTIE })).statusCode).toBe(400);
  });

  it('los lotes ocultos por volver a modo simple siguen existiendo y se listan', async () => {
    const { campo, cookie } = await setup();
    await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Norte' });
    await app.db.update(campos).set({ modoLotes: false }).where(eq(campos.id, campo.id));
    const rows = (await req(cookie, 'GET', `/campos/${campo.id}/lotes`)).json().lotes;
    expect(rows).toHaveLength(2);
  });
});

describe('permisos de lotes', () => {
  it('401 sin sesión; 403 sin acceso; lector lee pero no escribe; editor escribe', async () => {
    const { owner, campo } = await setup();
    expect((await req(null, 'GET', `/campos/${campo.id}/lotes`)).statusCode).toBe(401);

    const extra = await createUser(app);
    const exCookie = await loginAs(app, extra);
    expect((await req(exCookie, 'GET', `/campos/${campo.id}/lotes`)).statusCode).toBe(403);

    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const lc = await loginAs(app, lector);
    expect((await req(lc, 'GET', `/campos/${campo.id}/lotes`)).statusCode).toBe(200);
    expect((await req(lc, 'POST', `/campos/${campo.id}/lotes`, { name: 'X' })).statusCode).toBe(
      403,
    );
    const [def] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
    expect((await req(lc, 'PATCH', `/lotes/${def!.id}`, { name: 'Y' })).statusCode).toBe(403);
    expect((await req(exCookie, 'GET', `/lotes/${def!.id}/cultivos`)).statusCode).toBe(403);

    const editor = await createUser(app);
    await addMember(app, campo, editor, 'editor');
    const ec = await loginAs(app, editor);
    expect((await req(ec, 'POST', `/campos/${campo.id}/lotes`, { name: 'X' })).statusCode).toBe(
      201,
    );
    expect(owner).toBeTruthy();
  });

  it('404 con lote inexistente', async () => {
    const { cookie } = await setup();
    const res = await req(cookie, 'GET', '/lotes/00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
  });
});

describe('cultivos por campaña', () => {
  async function withLote() {
    const s = await setup();
    const [def] = await app.db.select().from(lotes).where(eq(lotes.campoId, s.campo.id));
    return { ...s, lote: def! };
  }

  it('CRUD completo', async () => {
    const { lote, cookie } = await withLote();
    const c = await req(cookie, 'POST', `/lotes/${lote.id}/cultivos`, {
      campana: '2025/26',
      cultivo: 'soja',
      fechaSiembra: '2025-11-10',
      fechaCosecha: '2026-04-20',
      rindeKgHa: 3500,
    });
    expect(c.statusCode).toBe(201);
    const id = c.json().id;
    expect(c.json().rindeKgHa).toBe(3500);
    const upd = await req(cookie, 'PATCH', `/lotes/${lote.id}/cultivos/${id}`, { rindeKgHa: 4000 });
    expect(upd.json().rindeKgHa).toBe(4000);
    const list = await req(cookie, 'GET', `/lotes/${lote.id}/cultivos`);
    expect(list.json().cultivos).toHaveLength(1);
    expect((await req(cookie, 'DELETE', `/lotes/${lote.id}/cultivos/${id}`)).statusCode).toBe(204);
    expect((await req(cookie, 'GET', `/lotes/${lote.id}/cultivos`)).json().cultivos).toHaveLength(
      0,
    );
  });

  it('400 si la cosecha es anterior a la siembra (en alta y en PATCH)', async () => {
    const { lote, cookie } = await withLote();
    const bad = await req(cookie, 'POST', `/lotes/${lote.id}/cultivos`, {
      campana: '2025/26',
      cultivo: 'soja',
      fechaSiembra: '2025-11-10',
      fechaCosecha: '2025-10-01',
    });
    expect(bad.statusCode).toBe(400);
    const ok = await req(cookie, 'POST', `/lotes/${lote.id}/cultivos`, {
      campana: '2025/26',
      cultivo: 'soja',
      fechaSiembra: '2025-11-10',
      fechaCosecha: '2025-11-10',
    });
    expect(ok.statusCode).toBe(201);
    const p = await req(cookie, 'PATCH', `/lotes/${lote.id}/cultivos/${ok.json().id}`, {
      fechaCosecha: '2025-01-01',
    });
    expect(p.statusCode).toBe(400);
  });

  it('400 si el rinde está fuera de 0–30000', async () => {
    const { lote, cookie } = await withLote();
    for (const rindeKgHa of [-1, 30001]) {
      const r = await req(cookie, 'POST', `/lotes/${lote.id}/cultivos`, {
        campana: '2025/26',
        cultivo: 'maiz',
        rindeKgHa,
      });
      expect(r.statusCode).toBe(400);
    }
    const lim = await req(cookie, 'POST', `/lotes/${lote.id}/cultivos`, {
      campana: '2025/26',
      cultivo: 'maiz',
      rindeKgHa: 30000,
    });
    expect(lim.statusCode).toBe(201);
  });

  it('409 por lote+campaña+cultivo repetido; permite doble cultivo y misma especie en otra campaña', async () => {
    const { lote, cookie } = await withLote();
    const post = (campana: string, cultivo: string) =>
      req(cookie, 'POST', `/lotes/${lote.id}/cultivos`, { campana, cultivo });
    expect((await post('2025/26', 'trigo')).statusCode).toBe(201);
    const dup = await post('2025/26', 'trigo');
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('cultivo_duplicado');
    expect((await post('2025/26', 'soja')).statusCode).toBe(201);
    expect((await post('2026/27', 'trigo')).statusCode).toBe(201);
    // PATCH que choca
    const s = (await post('2024/25', 'soja')).json();
    const clash = await req(cookie, 'PATCH', `/lotes/${lote.id}/cultivos/${s.id}`, {
      campana: '2025/26',
    });
    expect(clash.statusCode).toBe(409);
  });

  it('un cultivo de otro lote no es accesible por este lote (404)', async () => {
    const { lote, cookie, campo } = await withLote();
    const otro = (await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Otro' })).json();
    const c = (
      await req(cookie, 'POST', `/lotes/${otro.id}/cultivos`, {
        campana: '2025/26',
        cultivo: 'soja',
      })
    ).json();
    expect(
      (await req(cookie, 'PATCH', `/lotes/${lote.id}/cultivos/${c.id}`, { rindeKgHa: 1 }))
        .statusCode,
    ).toBe(404);
    expect((await req(cookie, 'DELETE', `/lotes/${lote.id}/cultivos/${c.id}`)).statusCode).toBe(
      404,
    );
  });

  it('lector lee pero no escribe cultivos', async () => {
    const { lote, campo } = await withLote();
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const lc = await loginAs(app, lector);
    expect((await req(lc, 'GET', `/lotes/${lote.id}/cultivos`)).statusCode).toBe(200);
    expect(
      (await req(lc, 'POST', `/lotes/${lote.id}/cultivos`, { campana: '2025/26', cultivo: 'soja' }))
        .statusCode,
    ).toBe(403);
  });
});

describe('getLotesConCultivoActual', () => {
  it('devuelve cada lote con los cultivos de la campaña pedida', async () => {
    const { campo, cookie } = await setup();
    const n = (
      await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'Norte', geom: SQUARE })
    ).json();
    await req(cookie, 'POST', `/lotes/${n.id}/cultivos`, { campana: '2025/26', cultivo: 'trigo' });
    await req(cookie, 'POST', `/lotes/${n.id}/cultivos`, { campana: '2025/26', cultivo: 'soja' });
    await req(cookie, 'POST', `/lotes/${n.id}/cultivos`, { campana: '2024/25', cultivo: 'maiz' });
    const res = await getLotesConCultivoActual(app.db, campo.id, '2025/26');
    expect(res).toHaveLength(2);
    const norte = res.find((l) => l.id === n.id)!;
    expect(norte.geom?.type).toBe('Polygon');
    expect(norte.cultivosActuales.map((c) => c.cultivo).sort()).toEqual(['soja', 'trigo']);
    expect(res.find((l) => l.isDefault)!.cultivosActuales).toEqual([]);
    expect(await getLotesConCultivoActual(app.db, campo.id, '2023/24')).toSatisfy(
      (r: { cultivosActuales: unknown[] }[]) => r.every((l) => l.cultivosActuales.length === 0),
    );
  });
});

describe('ficha del lote', () => {
  it('trae datos, cultivos de todas las campañas y análisis del lote; guarda código y notas', async () => {
    const { campo, cookie } = await setup();
    const n = (
      await req(cookie, 'POST', `/campos/${campo.id}/lotes`, {
        name: 'La Cañada',
        codigo: '12',
        notas: 'Napa alta en años húmedos',
      })
    ).json();
    expect(n.codigo).toBe('12');
    await req(cookie, 'POST', `/lotes/${n.id}/cultivos`, { campana: '2024/25', cultivo: 'maiz' });
    await req(cookie, 'POST', `/lotes/${n.id}/cultivos`, { campana: '2035/36', cultivo: 'soja' });
    const a = await req(cookie, 'POST', `/campos/${campo.id}/analisis-suelo`, {
      loteId: n.id,
      fecha: '2026-10-01',
      ph: 6.4,
    });
    expect(a.statusCode).toBe(201);
    const res = await req(cookie, 'GET', `/lotes/${n.id}/ficha`);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.lote.name).toBe('La Cañada');
    expect(body.lote.notas).toBe('Napa alta en años húmedos');
    expect(body.campanaActual).toMatch(/^\d{4}\/\d{2}$/);
    expect(body.cultivos.map((c: { campana: string }) => c.campana).sort()).toEqual([
      '2024/25',
      '2035/36',
    ]);
    expect(body.analisis).toHaveLength(1);
    expect(body.analisis[0].ph).toBe(6.4);
    const upd = await req(cookie, 'PATCH', `/lotes/${n.id}`, { codigo: null, notas: null });
    expect(upd.json().codigo).toBeNull();
  });

  it('no mezcla análisis de otro lote y respeta permisos', async () => {
    const { campo, cookie } = await setup();
    const a = (await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'A' })).json();
    const b = (await req(cookie, 'POST', `/campos/${campo.id}/lotes`, { name: 'B' })).json();
    await req(cookie, 'POST', `/campos/${campo.id}/analisis-suelo`, {
      loteId: b.id,
      fecha: '2026-10-01',
    });
    expect((await req(cookie, 'GET', `/lotes/${a.id}/ficha`)).json().analisis).toEqual([]);
    expect((await req(null, 'GET', `/lotes/${a.id}/ficha`)).statusCode).toBe(401);
  });
});
