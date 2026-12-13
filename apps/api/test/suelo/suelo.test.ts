import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { analisisSuelo, lotes, usageEvents } from '../../src/db/schema';
import { getUltimoAnalisisPorLote } from '../../src/modules/suelo/service';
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
  const [lote] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
  return { owner, campo, lote: lote!, cookie: await loginAs(app, owner) };
}

const call = (cookie: string | undefined, method: string, url: string, payload?: object) =>
  inject(app, { method, url: `/v1${url}`, payload, ...(cookie ? { cookie } : {}) } as never);

const pdfKey = (campoId: string, kind = 'analisis_pdf') =>
  `campos/${campoId}/${kind}/${randomUUID()}.pdf`;

describe('analisis-suelo', () => {
  it('crea (201), registra analisis_cargado y firma la URL del PDF', async () => {
    const { campo, lote, cookie } = await setup();
    const key = pdfKey(campo.id);
    const res = await call(cookie, 'POST', `/campos/${campo.id}/analisis-suelo`, {
      loteId: lote.id,
      fecha: '2026-03-05',
      ph: 6.5,
      moPct: 3.2,
      pPpm: 18,
      otros: { zn: { valor: 1.2, unidad: 'ppm' } },
      pdfKey: key,
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.ph).toBe(6.5);
    expect(body.otros.zn.valor).toBe(1.2);
    expect(body.pdfKey).toBe(key);
    expect(body.pdfUrl).toContain(encodeURI(key).replace(/\//g, '/'));
    expect(body.pdfUrl).toMatch(/exp=/);
    const events = await app.db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.type, 'analisis_cargado'));
    expect(events).toHaveLength(1);
  });

  it('lote_id obligatorio y del mismo campo', async () => {
    const { campo, cookie } = await setup();
    const other = await createCampo(app, await createUser(app));
    const [otherLote] = await app.db.select().from(lotes).where(eq(lotes.campoId, other.id));
    const url = `/campos/${campo.id}/analisis-suelo`;
    expect((await call(cookie, 'POST', url, { fecha: '2026-03-05' })).statusCode).toBe(400);
    const r = await call(cookie, 'POST', url, { loteId: otherLote!.id, fecha: '2026-03-05' });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe('invalid_lote');
  });

  it('valida rangos y otros', async () => {
    const { campo, lote, cookie } = await setup();
    const url = `/campos/${campo.id}/analisis-suelo`;
    const base = { loteId: lote.id, fecha: '2026-03-05' };
    for (const bad of [
      { ph: 2.9 },
      { ph: 10.1 },
      { moPct: -0.1 },
      { moPct: 20.1 },
      { pPpm: -1 },
      { pPpm: 500.1 },
      { otros: { zn: { valor: 'x', unidad: 'ppm' } } },
      { otros: { zn: { valor: 1 } } },
      { profundidadDesdeCm: 30, profundidadHastaCm: 20 },
    ]) {
      expect((await call(cookie, 'POST', url, { ...base, ...bad })).statusCode).toBe(400);
    }
    for (const ok of [{ ph: 3 }, { ph: 10 }, { moPct: 20 }, { pPpm: 500 }, { pPpm: 0 }]) {
      expect((await call(cookie, 'POST', url, { ...base, ...ok })).statusCode).toBe(201);
    }
  });

  it('pdfKey: otro campo, otro kind o traversal → 400 invalid_key', async () => {
    const { campo, lote, cookie } = await setup();
    const url = `/campos/${campo.id}/analisis-suelo`;
    const base = { loteId: lote.id, fecha: '2026-03-05' };
    for (const key of [
      pdfKey(randomUUID()),
      pdfKey(campo.id, 'campo_foto'),
      `campos/${campo.id}/analisis_pdf/../../x.pdf`,
    ]) {
      const r = await call(cookie, 'POST', url, { ...base, pdfKey: key });
      expect(r.statusCode).toBe(400);
      expect(r.json().error.code).toBe('invalid_key');
    }
  });

  it('permisos: lector lee y no escribe; sin acceso no lee; sin sesión 401', async () => {
    const { campo, lote, cookie } = await setup();
    const lector = await createUser(app);
    const outsider = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    const url = `/campos/${campo.id}/analisis-suelo`;
    const body = { loteId: lote.id, fecha: '2026-03-05' };
    expect((await call(cookie, 'POST', url, body)).statusCode).toBe(201);
    const lc = await loginAs(app, lector);
    expect((await call(lc, 'GET', url)).statusCode).toBe(200);
    expect((await call(lc, 'POST', url, body)).statusCode).toBe(403);
    const oc = await loginAs(app, outsider);
    expect([403, 404]).toContain((await call(oc, 'GET', url)).statusCode);
    expect((await call(undefined, 'GET', url)).statusCode).toBe(401);
  });

  it('lista con filtros, obtiene, edita (quita PDF) y borra', async () => {
    const { campo, lote, cookie } = await setup();
    const url = `/campos/${campo.id}/analisis-suelo`;
    const a = (
      await call(cookie, 'POST', url, {
        loteId: lote.id,
        fecha: '2026-01-01',
        pdfKey: pdfKey(campo.id),
      })
    ).json();
    await call(cookie, 'POST', url, { loteId: lote.id, fecha: '2026-06-01' });
    const list = (await call(cookie, 'GET', url)).json().analisis;
    expect(list.map((x: { fecha: string }) => x.fecha)).toEqual(['2026-06-01', '2026-01-01']);
    const f = (await call(cookie, 'GET', `${url}?desde=2026-03-01`)).json().analisis;
    expect(f).toHaveLength(1);
    expect((await call(cookie, 'GET', `${url}/${a.id}`)).statusCode).toBe(200);

    const p = await call(cookie, 'PATCH', `${url}/${a.id}`, { ph: 7, pdfKey: null });
    expect(p.statusCode).toBe(200);
    expect(p.json().ph).toBe(7);
    expect(p.json().pdfUrl).toBeNull();
    expect((await call(cookie, 'PATCH', `${url}/${a.id}`, { ph: 11 })).statusCode).toBe(400);

    expect((await call(cookie, 'DELETE', `${url}/${a.id}`)).statusCode).toBe(204);
    expect((await call(cookie, 'GET', `${url}/${a.id}`)).statusCode).toBe(404);
  });

  it('no accede a análisis de otro campo (404)', async () => {
    const { campo, lote, cookie } = await setup();
    const other = await createUser(app);
    const campo2 = await createCampo(app, other);
    const a = (
      await call(cookie, 'POST', `/campos/${campo.id}/analisis-suelo`, {
        loteId: lote.id,
        fecha: '2026-01-01',
      })
    ).json();
    const oc = await loginAs(app, other);
    const r = await call(oc, 'GET', `/campos/${campo2.id}/analisis-suelo/${a.id}`);
    expect(r.statusCode).toBe(404);
    expect(
      (await call(oc, 'DELETE', `/campos/${campo2.id}/analisis-suelo/${a.id}`)).statusCode,
    ).toBe(404);
  });

  it('getUltimoAnalisisPorLote devuelve el más reciente de cada lote', async () => {
    const { campo, lote, cookie } = await setup();
    const url = `/campos/${campo.id}/analisis-suelo`;
    const [l2] = await app.db
      .insert(lotes)
      .values({ campoId: campo.id, name: 'Lote 2' } as typeof lotes.$inferInsert)
      .returning();
    await call(cookie, 'POST', url, { loteId: lote.id, fecha: '2025-01-01', ph: 5 });
    await call(cookie, 'POST', url, { loteId: lote.id, fecha: '2026-01-01', ph: 6 });
    await call(cookie, 'POST', url, { loteId: l2!.id, fecha: '2024-01-01', ph: 7 });
    const rows = await getUltimoAnalisisPorLote(app.db, campo.id);
    const byLote = new Map(rows.map((r) => [r.loteId, r]));
    expect(rows).toHaveLength(2);
    expect(byLote.get(lote.id)?.ph).toBe(6);
    expect(byLote.get(l2!.id)?.ph).toBe(7);
    expect(await app.db.select().from(analisisSuelo)).toHaveLength(3);
  });
});
