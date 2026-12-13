import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campoMembers, campos, reportes } from '../../src/db/schema';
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

async function setup() {
  const owner = await createUser(app);
  const reporter = await createUser(app);
  const admin = await createUser(app, { isAdmin: true });
  const campo = await createCampo(app, owner);
  return { owner, reporter, admin, campo };
}
const report = async (user: { id: string }, campoId: string, tipo = 'falso') =>
  inject(app, {
    method: 'POST',
    url: `/v1/campos/${campoId}/reportes`,
    payload: { tipo, detalle: 'no existe' },
    cookie: await loginAs(app, user),
  });

describe('POST /v1/campos/:id/reportes', () => {
  it('201 crea un reporte abierto', async () => {
    const { reporter, campo } = await setup();
    const res = await report(reporter, campo.id);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ tipo: 'falso', status: 'abierto', reporterId: reporter.id });
  });

  it('401 sin sesión, 404 campo inexistente, 400 tipo inválido', async () => {
    const { reporter, campo } = await setup();
    expect(
      (
        await inject(app, {
          method: 'POST',
          url: `/v1/campos/${campo.id}/reportes`,
          payload: { tipo: 'falso' },
        })
      ).statusCode,
    ).toBe(401);
    expect((await report(reporter, '00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    expect((await report(reporter, campo.id, 'xxx')).statusCode).toBe(400);
  });

  it('429 al sexto reporte en el día; pasadas 24 h vuelve a permitir', async () => {
    const { reporter, campo } = await setup();
    for (let i = 0; i < 5; i++) expect((await report(reporter, campo.id)).statusCode).toBe(201);
    const sexto = await report(reporter, campo.id);
    expect(sexto.statusCode).toBe(429);
    expect(sexto.json().error.code).toBe('rate_limited');
    // otro usuario no se ve afectado
    const otro = await createUser(app);
    expect((await report(otro, campo.id)).statusCode).toBe(201);
    // viejos reportes (> 24 h) no cuentan
    await app.db
      .update(reportes)
      .set({ createdAt: new Date(app.clock.now().getTime() - 25 * 3600 * 1000) });
    expect((await report(reporter, campo.id)).statusCode).toBe(201);
  });
});

describe('admin reportes', () => {
  it('403 si no es admin (GET y PATCH), 401 sin sesión', async () => {
    const { reporter, campo } = await setup();
    const rep = (await report(reporter, campo.id)).json();
    const cookie = await loginAs(app, reporter);
    expect(
      (await inject(app, { method: 'GET', url: '/v1/admin/reportes', cookie })).statusCode,
    ).toBe(403);
    expect(
      (
        await inject(app, {
          method: 'PATCH',
          url: `/v1/admin/reportes/${rep.id}`,
          cookie,
          payload: { status: 'resuelto' },
        })
      ).statusCode,
    ).toBe(403);
    expect((await inject(app, { method: 'GET', url: '/v1/admin/reportes' })).statusCode).toBe(401);
  });

  it('lista filtrando por status', async () => {
    const { reporter, admin, campo } = await setup();
    const a = (await report(reporter, campo.id)).json();
    await report(reporter, campo.id, 'otro');
    const cookie = await loginAs(app, admin);
    await inject(app, {
      method: 'PATCH',
      url: `/v1/admin/reportes/${a.id}`,
      cookie,
      payload: { status: 'descartado', nota: 'ok' },
    });
    const abiertos = (
      await inject(app, { method: 'GET', url: '/v1/admin/reportes?status=abierto', cookie })
    ).json();
    expect(abiertos.items).toHaveLength(1);
    expect(abiertos.items[0]).toMatchObject({ tipo: 'otro', campoName: campo.name });
    const todos = (await inject(app, { method: 'GET', url: '/v1/admin/reportes', cookie })).json();
    expect(todos.items).toHaveLength(2);
  });

  it('PATCH resuelve con nota y registra resolvedBy/resolvedAt', async () => {
    const { reporter, admin, campo } = await setup();
    const rep = (await report(reporter, campo.id)).json();
    const res = await inject(app, {
      method: 'PATCH',
      url: `/v1/admin/reportes/${rep.id}`,
      cookie: await loginAs(app, admin),
      payload: { status: 'resuelto', nota: 'verificado' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'resuelto',
      nota: 'verificado',
      resolvedBy: admin.id,
    });
    expect(res.json().resolvedAt).toBeTruthy();
  });

  it('PATCH 404 reporte inexistente', async () => {
    const { admin } = await setup();
    const res = await inject(app, {
      method: 'PATCH',
      url: '/v1/admin/reportes/00000000-0000-4000-8000-000000000000',
      cookie: await loginAs(app, admin),
      payload: { status: 'resuelto' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('transferir responsable: agrega al nuevo y quita al anterior', async () => {
    const { owner, reporter, admin, campo } = await setup();
    const editor = await createUser(app);
    await addMember(app, campo, editor, 'editor');
    const rep = (await report(reporter, campo.id, 'es_mio')).json();
    const res = await inject(app, {
      method: 'PATCH',
      url: `/v1/admin/reportes/${rep.id}`,
      cookie: await loginAs(app, admin),
      payload: {
        status: 'resuelto',
        accion: { tipo: 'transferir_responsable', userId: reporter.id },
      },
    });
    expect(res.statusCode).toBe(200);
    const members = await app.db
      .select()
      .from(campoMembers)
      .where(eq(campoMembers.campoId, campo.id));
    const byUser = Object.fromEntries(members.map((m) => [m.userId, m.role]));
    expect(byUser[reporter.id]).toBe('responsable');
    expect(byUser[owner.id]).toBeUndefined();
    expect(byUser[editor.id]).toBe('editor');
  });

  it('transferir a un usuario inexistente: 404 y no cambia nada (transacción)', async () => {
    const { owner, reporter, admin, campo } = await setup();
    const rep = (await report(reporter, campo.id)).json();
    const res = await inject(app, {
      method: 'PATCH',
      url: `/v1/admin/reportes/${rep.id}`,
      cookie: await loginAs(app, admin),
      payload: {
        status: 'resuelto',
        accion: { tipo: 'transferir_responsable', userId: '00000000-0000-4000-8000-000000000000' },
      },
    });
    expect(res.statusCode).toBe(404);
    const members = await app.db
      .select()
      .from(campoMembers)
      .where(eq(campoMembers.campoId, campo.id));
    expect(members).toMatchObject([{ userId: owner.id, role: 'responsable' }]);
    const [r] = await app.db.select().from(reportes).where(eq(reportes.id, rep.id));
    expect(r!.status).toBe('abierto');
  });

  it('ocultar campo', async () => {
    const { reporter, admin, campo } = await setup();
    const rep = (await report(reporter, campo.id, 'falso')).json();
    const res = await inject(app, {
      method: 'PATCH',
      url: `/v1/admin/reportes/${rep.id}`,
      cookie: await loginAs(app, admin),
      payload: { status: 'resuelto', accion: { tipo: 'ocultar_campo' } },
    });
    expect(res.statusCode).toBe(200);
    const [c] = await app.db
      .select({ hidden: campos.hidden })
      .from(campos)
      .where(eq(campos.id, campo.id));
    expect(c!.hidden).toBe(true);
  });
});
