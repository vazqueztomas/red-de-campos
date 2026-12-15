import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  await ensureGeo(app);
});

async function campoConLluvia(
  datosPublicos: 'nada' | 'lluvias' | 'basicos',
  lluvias: Array<[string, number]>,
  name = `Campo ${randomUUID().slice(0, 4)}`,
) {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner, { name, datosPublicos });
  const cookie = await loginAs(app, owner);
  for (const [fecha, mm] of lluvias) {
    const res = await inject(app, {
      method: 'PUT',
      url: `/v1/campos/${campo.id}/lluvias/${randomUUID()}`,
      payload: { fecha, mm },
      cookie,
    });
    expect(res.statusCode).toBe(200);
  }
  return campo;
}

async function zonas(periodo?: string) {
  const viewer = await createUser(app);
  return inject(app, {
    method: 'GET',
    url: `/v1/lluvias/zonas${periodo ? `?periodo=${periodo}` : ''}`,
    cookie: await loginAs(app, viewer),
  });
}

describe('GET /lluvias/zonas', () => {
  it('exige sesión', async () => {
    expect((await inject(app, { method: 'GET', url: '/v1/lluvias/zonas' })).statusCode).toBe(401);
  });

  it('con menos de 3 campos no muestra la celda', async () => {
    await campoConLluvia('lluvias', [['2026-12-10', 20]]);
    await campoConLluvia('basicos', [['2026-12-11', 30]]);
    const body = (await zonas()).json();
    expect(body.minCampos).toBe(3);
    expect(body.celdas.filter((c: { fuente: string }) => c.fuente === 'campos')).toHaveLength(0);
  });

  it('con 3 campos muestra la mediana, sin contar los que no comparten ni los que no cargaron', async () => {
    await campoConLluvia('lluvias', [['2026-12-10', 10]]);
    await campoConLluvia('lluvias', [['2026-12-11', 20]]);
    await campoConLluvia('basicos', [['2026-12-12', 50]]);
    await campoConLluvia('nada', [['2026-12-12', 500]]); // no comparte: no cuenta
    await campoConLluvia('lluvias', []); // sin lluvia cargada: no cuenta como 0
    const body = (await zonas('7d')).json();
    const celdas = body.celdas.filter((c: { fuente: string }) => c.fuente === 'campos');
    expect(celdas).toHaveLength(1);
    expect(celdas[0]).toMatchObject({ mm: 20, campos: 3 });
    expect(body.hasta).toBe('2026-12-13');
    expect(body.desde).toBe('2026-12-07');
  });

  it('respeta el período', async () => {
    await campoConLluvia('lluvias', [['2026-11-20', 40]]);
    await campoConLluvia('lluvias', [['2026-11-21', 40]]);
    await campoConLluvia('lluvias', [['2026-11-22', 40]]);
    const campos = (r: { json(): { celdas: Array<{ fuente: string }> } }) =>
      r.json().celdas.filter((c) => c.fuente === 'campos');
    expect(campos(await zonas('7d'))).toHaveLength(0);
    expect(campos(await zonas('30d'))).toHaveLength(1);
    expect(campos(await zonas('campana'))).toHaveLength(1);
  });

  it('no filtra ids, nombres ni ubicación exacta de los campos', async () => {
    const a = await campoConLluvia('lluvias', [['2026-12-10', 10]], 'Secreto Uno');
    await campoConLluvia('lluvias', [['2026-12-10', 10]]);
    await campoConLluvia('lluvias', [['2026-12-10', 10]]);
    const res = await zonas();
    expect(res.body).not.toContain(a.id);
    expect(res.body).not.toContain('Secreto');
    for (const c of res.json().celdas)
      expect(Object.keys(c).sort()).toEqual(['bbox', 'campos', 'fuente', 'mm']);
  });

  it('rechaza un período inválido', async () => {
    expect((await zonas('1y')).statusCode).toBe(400);
  });
});
