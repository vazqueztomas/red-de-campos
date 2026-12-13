import { randomUUID } from 'node:crypto';
import { FichaSchema } from '@campos/shared/ficha';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lotes, usageEvents } from '../../src/db/schema';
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

type U = Parameters<typeof loginAs>[1];
async function get(user: U, id: string, headers: Record<string, string> = {}) {
  return inject(app, {
    method: 'GET',
    url: `/v1/campos/${id}/ficha`,
    headers,
    cookie: await loginAs(app, user),
  } as never);
}

async function setup() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  return { owner, campo };
}

describe('GET /campos/:id/ficha', () => {
  it('responsable, editor y lector reciben 200 con rol y esquema válido', async () => {
    const { owner, campo } = await setup();
    const editor = await createUser(app);
    const lector = await createUser(app);
    const exp = new Date(app.clock.now().getTime() + 5 * 86_400_000);
    await addMember(app, campo, editor, 'editor');
    await addMember(app, campo, lector, 'lector', exp);

    for (const [u, role, expiresAt] of [
      [owner, 'responsable', null],
      [editor, 'editor', null],
      [lector, 'lector', exp.toISOString()],
    ] as const) {
      const res = await get(u, campo.id);
      expect(res.statusCode).toBe(200);
      const body = FichaSchema.parse(res.json());
      expect(body.role).toBe(role);
      expect(body.expiresAt).toBe(expiresAt);
      expect(body.campo.id).toBe(campo.id);
      expect(body.acumulados.actual.length).toBeGreaterThan(0);
      expect(res.headers['cache-control']).toBe('private, no-cache');
      expect(res.headers.etag).toBeTruthy();
    }
  });

  it('sin acceso 403 y acceso vencido 403', async () => {
    const { campo } = await setup();
    const extra = await createUser(app);
    expect((await get(extra, campo.id)).statusCode).toBe(403);
    await addMember(app, campo, extra, 'lector', new Date(app.clock.now().getTime() - 1000));
    expect((await get(extra, campo.id)).statusCode).toBe(403);
  });

  it('arma lotes con cultivos, análisis, lluvias, acumulados y novedades; registra ficha_vista', async () => {
    const { owner, campo } = await setup();
    const cookie = await loginAs(app, owner);
    const call = (method: string, url: string, payload?: object) =>
      inject(app, { method, url: `/v1${url}`, payload, cookie } as never);
    const [lote] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
    const hoy = app.clock.now().toISOString().slice(0, 10);
    const campana = (await get(owner, campo.id)).json().acumulados.campanaActual as string;
    await call('POST', `/lotes/${lote!.id}/cultivos`, { campana, cultivo: 'soja' });
    await call('POST', `/campos/${campo.id}/analisis-suelo`, {
      loteId: lote!.id,
      fecha: hoy,
      ph: 6.4,
    });
    await call('PUT', `/campos/${campo.id}/lluvias/${randomUUID()}`, { fecha: hoy, mm: 12 });
    await call('POST', `/campos/${campo.id}/novedades`, { fecha: hoy, texto: 'Sembramos' });

    const res = await get(owner, campo.id);
    const body = FichaSchema.parse(res.json());
    expect(body.lotes[0]!.cultivosActuales.map((c) => c.cultivo)).toEqual(['soja']);
    expect(body.ultimoAnalisisPorLote).toHaveLength(1);
    expect(body.ultimasLluvias).toHaveLength(1);
    expect(body.acumulados.actual.find((a) => a.pluviometroId === null)!.total.mmTotal).toBe(12);
    expect(body.acumulados.campanaAnterior).not.toBe(body.acumulados.campanaActual);
    expect(body.ultimasNovedades).toHaveLength(1);
    const events = await app.db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.type, 'ficha_vista'));
    expect(events.length).toBeGreaterThan(0);
  });

  it('If-None-Match igual → 304; cargar una lluvia cambia el ETag', async () => {
    const { owner, campo } = await setup();
    const first = await get(owner, campo.id);
    const etag = first.headers.etag as string;
    // generatedAt cambia entre requests pero el ETag no
    await new Promise((r) => setTimeout(r, 5));
    const second = await get(owner, campo.id, { 'if-none-match': etag });
    expect(second.statusCode).toBe(304);
    const again = await get(owner, campo.id);
    expect(again.json().generatedAt).not.toBe(first.json().generatedAt);
    expect(again.headers.etag).toBe(etag);
    expect(second.body).toBe('');
    expect(second.headers.etag).toBe(etag);

    const hoy = app.clock.now().toISOString().slice(0, 10);
    const put = await inject(app, {
      method: 'PUT',
      url: `/v1/campos/${campo.id}/lluvias/${randomUUID()}`,
      payload: { fecha: hoy, mm: 5 },
      cookie: await loginAs(app, owner),
    } as never);
    expect(put.statusCode).toBeLessThan(300);
    const third = await get(owner, campo.id, { 'if-none-match': etag });
    expect(third.statusCode).toBe(200);
    expect(third.headers.etag).not.toBe(etag);
  });
});
