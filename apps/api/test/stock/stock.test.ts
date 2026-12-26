import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lotes } from '../../src/db/schema';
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
  const campo = await createCampo(app, owner);
  const lector = await createUser(app);
  const editor = await createUser(app);
  const outsider = await createUser(app);
  await addMember(app, campo, lector, 'lector');
  await addMember(app, campo, editor, 'editor');
  const [lote] = await app.db
    .insert(lotes)
    .values({ campoId: campo.id, name: 'Lote 1' })
    .returning();
  return { owner, campo, lector, editor, outsider, lote: lote! };
}

async function call(
  user: { id: string } | null,
  method: 'GET' | 'PUT' | 'DELETE',
  url: string,
  payload?: unknown,
) {
  return inject(app, {
    method,
    url: `/v1${url}`,
    ...(payload !== undefined ? { payload: payload as object } : {}),
    ...(user ? { cookie: await loginAs(app, user) } : {}),
  });
}

async function crearInsumo(user: { id: string }, campoId: string, over = {}) {
  const id = randomUUID();
  const res = await call(user, 'PUT', `/campos/${campoId}/stock/insumos/${id}`, {
    nombre: 'Gasoil',
    categoria: 'gasoil',
    unidad: 'l',
    minimo: 200,
    ...over,
  });
  return { id, res };
}

const mov = (insumoId: string, tipo: 'entrada' | 'salida', cantidad: number, over = {}) => ({
  insumoId,
  tipo,
  cantidad,
  fecha: '2026-12-10',
  ...over,
});

describe('stock de insumos', () => {
  it('calcula el saldo con entradas y salidas y avisa cuando está bajo', async () => {
    const { owner, campo, lote } = await setup();
    const { id, res } = await crearInsumo(owner, campo.id);
    expect(res.statusCode).toBe(201);
    const m1 = randomUUID();
    const a = await call(
      owner,
      'PUT',
      `/campos/${campo.id}/stock/movimientos/${m1}`,
      mov(id, 'entrada', 1000),
    );
    expect(a.statusCode).toBe(201);
    const b = await call(
      owner,
      'PUT',
      `/campos/${campo.id}/stock/movimientos/${randomUUID()}`,
      mov(id, 'salida', 850.5, { loteId: lote.id, nota: 'Siembra' }),
    );
    expect(b.json().saldo).toBe(149.5);
    const g = (await call(owner, 'GET', `/campos/${campo.id}/stock`)).json();
    expect(g.insumos).toHaveLength(1);
    expect(g.insumos[0]).toMatchObject({ nombre: 'Gasoil', saldo: 149.5, bajo: true });
    expect(g.movimientos).toHaveLength(2);
    expect(g.movimientos.find((m: { tipo: string }) => m.tipo === 'salida').loteNombre).toBe(
      'Lote 1',
    );
  });

  it('es idempotente y no deja saldo negativo', async () => {
    const { owner, campo } = await setup();
    const { id } = await crearInsumo(owner, campo.id);
    const m = randomUUID();
    const url = `/campos/${campo.id}/stock/movimientos/${m}`;
    expect((await call(owner, 'PUT', url, mov(id, 'entrada', 100))).statusCode).toBe(201);
    expect((await call(owner, 'PUT', url, mov(id, 'entrada', 100))).statusCode).toBe(200);
    const g = (await call(owner, 'GET', `/campos/${campo.id}/stock`)).json();
    expect(g.insumos[0].saldo).toBe(100);
    const sal = await call(
      owner,
      'PUT',
      `/campos/${campo.id}/stock/movimientos/${randomUUID()}`,
      mov(id, 'salida', 101),
    );
    expect(sal.statusCode).toBe(409);
    expect(sal.json().error.code).toBe('stock_insuficiente');
  });

  it('no deja borrar una entrada de la que dependen las salidas', async () => {
    const { owner, campo } = await setup();
    const { id } = await crearInsumo(owner, campo.id);
    const e = randomUUID();
    await call(owner, 'PUT', `/campos/${campo.id}/stock/movimientos/${e}`, mov(id, 'entrada', 100));
    await call(
      owner,
      'PUT',
      `/campos/${campo.id}/stock/movimientos/${randomUUID()}`,
      mov(id, 'salida', 60),
    );
    const del = await call(owner, 'DELETE', `/campos/${campo.id}/stock/movimientos/${e}`);
    expect(del.statusCode).toBe(409);
  });

  it('permisos: el editor escribe, el lector solo lee, ajenos no ven nada', async () => {
    const { owner, editor, lector, outsider, campo } = await setup();
    expect((await crearInsumo(editor, campo.id)).res.statusCode).toBe(201);
    expect((await crearInsumo(lector, campo.id)).res.statusCode).toBe(403);
    expect((await call(lector, 'GET', `/campos/${campo.id}/stock`)).statusCode).toBe(200);
    expect(
      (await call(outsider, 'GET', `/campos/${campo.id}/stock`)).statusCode,
    ).toBeGreaterThanOrEqual(403);
    expect((await call(null, 'GET', `/campos/${campo.id}/stock`)).statusCode).toBe(401);
    expect(owner).toBeTruthy();
  });

  it('rechaza lote o insumo de otro campo y cantidades inválidas', async () => {
    const { owner, campo } = await setup();
    const otro = await createCampo(app, owner);
    const { id } = await crearInsumo(owner, otro.id);
    const url = `/campos/${campo.id}/stock/movimientos/${randomUUID()}`;
    expect((await call(owner, 'PUT', url, mov(id, 'entrada', 5))).statusCode).toBe(400);
    const mio = (await crearInsumo(owner, campo.id)).id;
    expect((await call(owner, 'PUT', url, mov(mio, 'entrada', 0))).statusCode).toBe(400);
    expect(
      (await call(owner, 'PUT', url, mov(mio, 'entrada', 5, { loteId: randomUUID() }))).statusCode,
    ).toBe(400);
  });

  it('borrar un insumo borra sus movimientos', async () => {
    const { owner, campo } = await setup();
    const { id } = await crearInsumo(owner, campo.id);
    await call(
      owner,
      'PUT',
      `/campos/${campo.id}/stock/movimientos/${randomUUID()}`,
      mov(id, 'entrada', 5),
    );
    expect(
      (await call(owner, 'DELETE', `/campos/${campo.id}/stock/insumos/${id}`)).statusCode,
    ).toBe(204);
    const g = (await call(owner, 'GET', `/campos/${campo.id}/stock`)).json();
    expect(g.insumos).toHaveLength(0);
    expect(g.movimientos).toHaveLength(0);
  });
});
