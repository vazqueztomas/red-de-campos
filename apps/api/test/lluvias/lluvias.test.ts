import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lluviaAcumulados, lluvias, pluviometros, usageEvents } from '../../src/db/schema';
import { getAcumuladosCampana, recalcularAcumulados } from '../../src/modules/lluvias/acumulados';
import { getUltimasLluvias } from '../../src/modules/lluvias/service';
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

async function setup() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  return { owner, campo, cookie: await loginAs(app, owner) };
}

const put = (cookie: string, campoId: string, id: string, payload: object) =>
  inject(app, { method: 'PUT', url: `/v1/campos/${campoId}/lluvias/${id}`, payload, cookie });

async function acum(
  campoId: string,
  tipo: 'mes' | 'campana' | 'anio',
  periodo: string,
  pluv: string | null = null,
) {
  const [r] = await app.db
    .select()
    .from(lluviaAcumulados)
    .where(
      and(
        eq(lluviaAcumulados.campoId, campoId),
        pluv ? eq(lluviaAcumulados.pluviometroId, pluv) : isNull(lluviaAcumulados.pluviometroId),
        eq(lluviaAcumulados.periodoTipo, tipo),
        eq(lluviaAcumulados.periodo, periodo),
      ),
    );
  return r;
}

describe('PUT /campos/:id/lluvias/:lluviaId', () => {
  it('lector 403, editor 200, sin sesión 401', async () => {
    const { campo, owner } = await setup();
    const lector = await createUser(app);
    const editor = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    await addMember(app, campo, editor, 'editor');
    const body = { fecha: '2026-03-05', mm: 10 };
    expect((await put(await loginAs(app, lector), campo.id, randomUUID(), body)).statusCode).toBe(
      403,
    );
    expect((await put(await loginAs(app, editor), campo.id, randomUUID(), body)).statusCode).toBe(
      200,
    );
    expect(
      (
        await inject(app, {
          method: 'PUT',
          url: `/v1/campos/${campo.id}/lluvias/${randomUUID()}`,
          payload: body,
        })
      ).statusCode,
    ).toBe(401);
    expect(owner).toBeTruthy();
  });

  it('es idempotente: el mismo PUT dos veces deja una fila y un solo evento', async () => {
    const { campo, cookie } = await setup();
    const id = randomUUID();
    const body = { fecha: '2026-03-05', mm: 10, nota: 'x' };
    expect((await put(cookie, campo.id, id, body)).statusCode).toBe(200);
    expect((await put(cookie, campo.id, id, body)).statusCode).toBe(200);
    expect(await app.db.select().from(lluvias)).toHaveLength(1);
    const events = await app.db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.type, 'lluvia_cargada'));
    expect(events).toHaveLength(1);
    expect((await acum(campo.id, 'mes', '2026-03'))?.mmTotal).toBe(10);
  });

  it('mismo campo y fecha con otro id → 409 lluvia_duplicada_fecha', async () => {
    const { campo, cookie } = await setup();
    await put(cookie, campo.id, randomUUID(), { fecha: '2026-03-05', mm: 10 });
    const res = await put(cookie, campo.id, randomUUID(), { fecha: '2026-03-05', mm: 5 });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('lluvia_duplicada_fecha');
  });

  it('mm = 600 → 400', async () => {
    const { campo, cookie } = await setup();
    const res = await put(cookie, campo.id, randomUUID(), { fecha: '2026-03-05', mm: 600 });
    expect(res.statusCode).toBe(400);
  });

  it('pluviómetro de otro campo → 400', async () => {
    const { campo, cookie, owner } = await setup();
    const otro = await createCampo(app, owner);
    const [p] = await app.db
      .insert(pluviometros)
      .values({ campoId: otro.id, name: 'P' })
      .returning();
    const res = await put(cookie, campo.id, randomUUID(), {
      fecha: '2026-03-05',
      mm: 1,
      pluviometroId: p!.id,
    });
    expect(res.statusCode).toBe(400);
  });

  it('acumulados: mes, campaña y año; cambiar la fecha recalcula viejo y nuevo', async () => {
    const { campo, cookie } = await setup();
    const a = randomUUID();
    const b = randomUUID();
    await put(cookie, campo.id, a, { fecha: '2026-03-05', mm: 10 });
    await put(cookie, campo.id, b, { fecha: '2026-03-20', mm: 20 });
    expect((await acum(campo.id, 'mes', '2026-03'))?.mmTotal).toBe(30);
    expect((await acum(campo.id, 'campana', '2025/26'))?.mmTotal).toBe(30);
    expect((await acum(campo.id, 'anio', '2026'))?.mmTotal).toBe(30);
    expect((await acum(campo.id, 'mes', '2026-03'))?.diasConLluvia).toBe(2);

    await put(cookie, campo.id, b, { fecha: '2026-07-02', mm: 20 });
    expect((await acum(campo.id, 'mes', '2026-03'))?.mmTotal).toBe(10);
    expect((await acum(campo.id, 'campana', '2025/26'))?.mmTotal).toBe(10);
    expect((await acum(campo.id, 'campana', '2026/27'))?.mmTotal).toBe(20);
    expect((await acum(campo.id, 'anio', '2026'))?.mmTotal).toBe(30);
  });

  it('los acumulados son por pluviómetro y no se suman entre sí', async () => {
    const { campo, cookie } = await setup();
    const r = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${campo.id}/pluviometros`,
      payload: { name: 'Norte' },
      cookie,
    });
    const pid = r.json().id;
    await put(cookie, campo.id, randomUUID(), { fecha: '2026-03-05', mm: 10 });
    // misma fecha, otro pluviómetro: permitido
    expect(
      (
        await put(cookie, campo.id, randomUUID(), {
          fecha: '2026-03-05',
          mm: 7,
          pluviometroId: pid,
        })
      ).statusCode,
    ).toBe(200);
    expect((await acum(campo.id, 'mes', '2026-03'))?.mmTotal).toBe(10);
    expect((await acum(campo.id, 'mes', '2026-03', pid))?.mmTotal).toBe(7);
  });

  it('cambiar el pluviómetro de una lluvia recalcula origen y destino', async () => {
    const { campo, cookie } = await setup();
    const pid = (
      await inject(app, {
        method: 'POST',
        url: `/v1/campos/${campo.id}/pluviometros`,
        payload: { name: 'N' },
        cookie,
      })
    ).json().id;
    const id = randomUUID();
    await put(cookie, campo.id, id, { fecha: '2026-03-05', mm: 10 });
    await put(cookie, campo.id, id, { fecha: '2026-03-05', mm: 10, pluviometroId: pid });
    expect((await acum(campo.id, 'mes', '2026-03'))?.mmTotal).toBe(0);
    expect((await acum(campo.id, 'mes', '2026-03', pid))?.mmTotal).toBe(10);
  });

  it('usa el campaign_start_month del país (UY también 7; probar enero)', async () => {
    const { campo } = await setup();
    await app.db.execute(
      `UPDATE countries SET campaign_start_month = 1 WHERE code = 'AR'` as never,
    );
    await recalcularAcumulados(app.db, campo.id, null, ['2026-03-05']);
    expect((await acum(campo.id, 'campana', '2026'))?.periodoTipo).toBe('campana');
    await app.db.execute(
      `UPDATE countries SET campaign_start_month = 7 WHERE code = 'AR'` as never,
    );
  });
});

describe('DELETE /campos/:id/lluvias/:lluviaId', () => {
  it('borra y recalcula; lector 403; inexistente 404', async () => {
    const { campo, cookie } = await setup();
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const id = randomUUID();
    await put(cookie, campo.id, id, { fecha: '2026-03-05', mm: 10 });
    const url = `/v1/campos/${campo.id}/lluvias/${id}`;
    expect(
      (await inject(app, { method: 'DELETE', url, cookie: await loginAs(app, lector) })).statusCode,
    ).toBe(403);
    expect((await inject(app, { method: 'DELETE', url, cookie })).statusCode).toBe(204);
    expect(await app.db.select().from(lluvias)).toHaveLength(0);
    expect((await acum(campo.id, 'mes', '2026-03'))?.mmTotal).toBe(0);
    expect((await acum(campo.id, 'anio', '2026'))?.diasConLluvia).toBe(0);
    expect((await inject(app, { method: 'DELETE', url, cookie })).statusCode).toBe(404);
  });
});

describe('GET lluvias y acumulados', () => {
  it('lluvias con rango, orden descendente; lector puede leer; sin acceso 403', async () => {
    const { campo, cookie } = await setup();
    for (const f of ['2026-03-05', '2026-03-20', '2026-04-01']) {
      await put(cookie, campo.id, randomUUID(), { fecha: f, mm: 5 });
    }
    const res = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/lluvias?desde=2026-03-10&hasta=2026-04-01`,
      cookie,
    });
    expect(res.json().lluvias.map((l: { fecha: string }) => l.fecha)).toEqual([
      '2026-04-01',
      '2026-03-20',
    ]);
    const ajeno = await createUser(app);
    expect(
      (
        await inject(app, {
          method: 'GET',
          url: `/v1/campos/${campo.id}/lluvias`,
          cookie: await loginAs(app, ajeno),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await inject(app, {
          method: 'GET',
          url: `/v1/campos/${campo.id}/lluvias?desde=ayer`,
          cookie,
        })
      ).statusCode,
    ).toBe(400);
  });

  it('acumulados de campaña: total y 12 meses (con ceros)', async () => {
    const { campo, cookie } = await setup();
    await put(cookie, campo.id, randomUUID(), { fecha: '2026-03-05', mm: 10 });
    await put(cookie, campo.id, randomUUID(), { fecha: '2025-07-01', mm: 4.5 });
    const res = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/lluvias/acumulados?campana=2025/26`,
      cookie,
    });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.total).toEqual({ mmTotal: 14.5, diasConLluvia: 2 });
    expect(j.meses).toHaveLength(12);
    expect(j.meses[0]).toEqual({ periodo: '2025-07', mmTotal: 4.5, diasConLluvia: 1 });
    expect(j.meses[11].periodo).toBe('2026-06');
    expect(j.meses.find((m: { periodo: string }) => m.periodo === '2026-03').mmTotal).toBe(10);
    expect(j.meses.find((m: { periodo: string }) => m.periodo === '2025-09').mmTotal).toBe(0);
    expect(
      (
        await inject(app, {
          method: 'GET',
          url: `/v1/campos/${campo.id}/lluvias/acumulados?campana=2025`,
          cookie,
        })
      ).statusCode,
    ).toBe(400);
  });

  it('getUltimasLluvias y getAcumuladosCampana (para la ficha)', async () => {
    const { campo, cookie } = await setup();
    for (let i = 1; i <= 5; i++)
      await put(cookie, campo.id, randomUUID(), { fecha: `2026-03-0${i}`, mm: 1 });
    const ult = await getUltimasLluvias(app.db, campo.id, 3);
    expect(ult.map((l) => l.fecha)).toEqual(['2026-03-05', '2026-03-04', '2026-03-03']);
    expect((await getAcumuladosCampana(app.db, campo.id, '2025/26')).total.mmTotal).toBe(5);
  });
});

describe('pluviómetros', () => {
  const base = (id: string) => `/v1/campos/${id}/pluviometros`;

  it('CRUD; lector lee pero no escribe', async () => {
    const { campo, cookie } = await setup();
    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const lc = await loginAs(app, lector);
    const c = await inject(app, {
      method: 'POST',
      url: base(campo.id),
      payload: { name: 'Norte', location: { lat: -33.9, lng: -60.5 } },
      cookie,
    });
    expect(c.statusCode).toBe(201);
    expect(c.json().location).toEqual({ lat: -33.9, lng: -60.5 });
    const pid = c.json().id;
    expect(
      (
        await inject(app, {
          method: 'POST',
          url: base(campo.id),
          payload: { name: 'X' },
          cookie: lc,
        })
      ).statusCode,
    ).toBe(403);
    const u = await inject(app, {
      method: 'PATCH',
      url: `${base(campo.id)}/${pid}`,
      payload: { name: 'Sur' },
      cookie,
    });
    expect(u.json()).toMatchObject({ name: 'Sur', location: null });
    const l = await inject(app, { method: 'GET', url: base(campo.id), cookie: lc });
    expect(l.json().pluviometros).toHaveLength(1);
    expect(
      (await inject(app, { method: 'DELETE', url: `${base(campo.id)}/${pid}`, cookie })).statusCode,
    ).toBe(204);
    expect(
      (await inject(app, { method: 'DELETE', url: `${base(campo.id)}/${pid}`, cookie })).statusCode,
    ).toBe(404);
  });

  async function conLluvias() {
    const s = await setup();
    const mk = async (name: string) =>
      (
        await inject(app, {
          method: 'POST',
          url: base(s.campo.id),
          payload: { name },
          cookie: s.cookie,
        })
      ).json().id as string;
    const a = await mk('A');
    const b = await mk('B');
    await put(s.cookie, s.campo.id, randomUUID(), {
      fecha: '2026-03-05',
      mm: 10,
      pluviometroId: a,
    });
    await put(s.cookie, s.campo.id, randomUUID(), { fecha: '2026-03-06', mm: 5, pluviometroId: a });
    return { ...s, a, b };
  }

  it('borrar con lluvias sin moverA → 409', async () => {
    const { campo, cookie, a } = await conLluvias();
    const res = await inject(app, { method: 'DELETE', url: `${base(campo.id)}/${a}`, cookie });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('pluviometro_con_lluvias');
  });

  it('moverA otro pluviómetro: mueve y recalcula el destino', async () => {
    const { campo, cookie, a, b } = await conLluvias();
    await put(cookie, campo.id, randomUUID(), { fecha: '2026-03-20', mm: 2, pluviometroId: b });
    const res = await inject(app, {
      method: 'DELETE',
      url: `${base(campo.id)}/${a}?moverA=${b}`,
      cookie,
    });
    expect(res.statusCode).toBe(204);
    expect((await acum(campo.id, 'mes', '2026-03', b))?.mmTotal).toBe(17);
    expect((await acum(campo.id, 'mes', '2026-03', b))?.diasConLluvia).toBe(3);
    expect(await acum(campo.id, 'mes', '2026-03', a)).toBeUndefined();
    expect(await app.db.select().from(lluvias).where(eq(lluvias.pluviometroId, b))).toHaveLength(3);
  });

  it('moverA=campo: pasan a lluvias sin pluviómetro', async () => {
    const { campo, cookie, a } = await conLluvias();
    expect(
      (await inject(app, { method: 'DELETE', url: `${base(campo.id)}/${a}?moverA=campo`, cookie }))
        .statusCode,
    ).toBe(204);
    expect((await acum(campo.id, 'campana', '2025/26'))?.mmTotal).toBe(15);
  });

  it('fecha repetida en el destino → 409 y no mueve nada', async () => {
    const { campo, cookie, a, b } = await conLluvias();
    await put(cookie, campo.id, randomUUID(), { fecha: '2026-03-06', mm: 2, pluviometroId: b });
    const res = await inject(app, {
      method: 'DELETE',
      url: `${base(campo.id)}/${a}?moverA=${b}`,
      cookie,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('lluvia_duplicada_fecha');
    expect(await app.db.select().from(lluvias).where(eq(lluvias.pluviometroId, a))).toHaveLength(2);
    expect(await app.db.select().from(pluviometros).where(eq(pluviometros.id, a))).toHaveLength(1);
    expect((await acum(campo.id, 'mes', '2026-03', b))?.mmTotal).toBe(2);
  });

  it('destino inválido (otro campo o mismo pluviómetro) → 400', async () => {
    const { campo, cookie, owner, a } = await conLluvias();
    const otro = await createCampo(app, owner);
    const [p] = await app.db
      .insert(pluviometros)
      .values({ campoId: otro.id, name: 'Z' })
      .returning();
    expect(
      (
        await inject(app, {
          method: 'DELETE',
          url: `${base(campo.id)}/${a}?moverA=${p!.id}`,
          cookie,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await inject(app, { method: 'DELETE', url: `${base(campo.id)}/${a}?moverA=${a}`, cookie }))
        .statusCode,
    ).toBe(400);
  });
});
