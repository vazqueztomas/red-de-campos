import { randomUUID } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config';
import { adminAudit, opiniones } from '../../src/db/schema';
import { createUser, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock(new Date().toISOString());
const TOMAS = 'tomas@example.com';
const KEY = 'clave-super-admin-de-prueba';
const SA_CONFIG: Partial<Config> = {
  SUPERADMIN_MODE: 'on',
  SUPERADMIN_EMAILS: [TOMAS],
  SUPERADMIN_ACCESS_KEY: KEY,
};

let app: Awaited<ReturnType<typeof buildTestApp>>;

beforeAll(async () => {
  app = await buildTestApp({ clock, config: SA_CONFIG });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
});

const send = (payload: Record<string, unknown>, cookie?: string) =>
  inject(app, { method: 'POST', url: '/v1/opiniones', payload, cookie });

const body = (over: Record<string, unknown> = {}) => ({
  clientId: randomUUID(),
  puntaje: 5,
  tipo: 'elogio',
  mensaje: 'Muy útil para anotar la lluvia',
  pantalla: 'inicio',
  version: '1.0.0',
  ...over,
});

function cookieOf(jar: string, res: LightMyRequestResponse): string {
  const extra = res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  return [jar, extra].filter(Boolean).join('; ');
}

async function superAdmin() {
  const tomas = await createUser(app, { email: TOMAS, nombre: 'Tomas' });
  const jar = await loginAs(app, tomas);
  const res = await inject(app, {
    method: 'POST',
    url: '/v1/superadmin/unlock',
    cookie: jar,
    payload: { key: KEY },
  });
  expect(res.statusCode).toBe(200);
  return cookieOf(jar, res);
}

describe('POST /v1/opiniones', () => {
  it('acepta una opinión anónima y no guarda nada personal', async () => {
    const res = await send(body({ contactoOk: true, contacto: '11 5555 0000' }));
    expect(res.statusCode).toBe(201);
    const [row] = await app.db.select().from(opiniones);
    expect(row).toMatchObject({
      userId: null,
      puntaje: 5,
      tipo: 'elogio',
      contactoOk: true,
      contacto: '11 5555 0000',
      pantalla: 'inicio',
    });
  });

  it('con sesión guarda el usuario y descarta el contacto si no lo autoriza', async () => {
    const u = await createUser(app);
    const res = await send(body({ contactoOk: false, contacto: 'a@b.com' }), await loginAs(app, u));
    expect(res.statusCode).toBe(201);
    const [row] = await app.db.select().from(opiniones);
    expect(row?.userId).toBe(u.id);
    expect(row?.contacto).toBeNull();
  });

  it('es idempotente por clientId (reenvío desde la cola sin conexión)', async () => {
    const b = body();
    expect((await send(b)).statusCode).toBe(201);
    expect((await send(b)).statusCode).toBe(201);
    expect(await app.db.select().from(opiniones)).toHaveLength(1);
  });

  it('valida puntaje y tipo', async () => {
    expect((await send(body({ puntaje: 6 }))).statusCode).toBe(400);
    expect((await send(body({ puntaje: 0 }))).statusCode).toBe(400);
    expect((await send(body({ tipo: 'spam' }))).statusCode).toBe(400);
    expect((await send(body({ mensaje: 'x'.repeat(1001) }))).statusCode).toBe(400);
  });

  it('el campo trampa descarta el envío sin guardar', async () => {
    expect((await send(body({ sitio: 'http://spam' }))).statusCode).toBe(201);
    expect(await app.db.select().from(opiniones)).toHaveLength(0);
  });

  it('limita a 5 por hora por IP', async () => {
    for (let i = 0; i < 5; i++) expect((await send(body())).statusCode).toBe(201);
    expect((await send(body())).statusCode).toBe(429);
  });

  it('las cuentas demo no guardan opiniones', async () => {
    const demo = await createUser(app, { email: 'responsable@demo.tranquera.invalid' });
    expect((await send(body(), await loginAs(app, demo))).statusCode).toBe(201);
    expect(await app.db.select().from(opiniones)).toHaveLength(0);
  });
});

describe('super admin: opiniones', () => {
  it('404 para quien no es super admin', async () => {
    const u = await createUser(app);
    const cookie = await loginAs(app, u);
    const res = await inject(app, { method: 'GET', url: '/v1/superadmin/opiniones', cookie });
    expect(res.statusCode).toBe(404);
  });

  it('lista con promedio, filtros y marca como leída (auditado)', async () => {
    await send(body({ puntaje: 5, tipo: 'elogio' }));
    await send(body({ puntaje: 2, tipo: 'problema', mensaje: 'No carga la lluvia' }));
    await send(body({ puntaje: 4, tipo: 'idea' }));
    const jar = await superAdmin();

    const all = await inject(app, { method: 'GET', url: '/v1/superadmin/opiniones', cookie: jar });
    expect(all.statusCode).toBe(200);
    const data = all.json();
    expect(data.total).toBe(3);
    expect(data.resumen).toMatchObject({ total: 3, sinLeer: 3, promedio: 3.67 });
    expect(data.resumen.porPuntaje).toMatchObject({ '2': 1, '4': 1, '5': 1, '1': 0 });

    const prob = await inject(app, {
      method: 'GET',
      url: '/v1/superadmin/opiniones?tipo=problema',
      cookie: jar,
    });
    expect(prob.json().items).toHaveLength(1);
    expect(prob.json().items[0].mensaje).toBe('No carga la lluvia');

    const id = prob.json().items[0].id as string;
    const patch = await inject(app, {
      method: 'PATCH',
      url: `/v1/superadmin/opiniones/${id}`,
      cookie: jar,
      payload: { leida: true },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().leidaAt).not.toBeNull();

    const sinLeer = await inject(app, {
      method: 'GET',
      url: '/v1/superadmin/opiniones?leida=no',
      cookie: jar,
    });
    expect(sinLeer.json().items).toHaveLength(2);
    expect(sinLeer.json().resumen.sinLeer).toBe(2);
    const audits = await app.db.select().from(adminAudit);
    expect(audits.some((a) => a.action === 'opinion_leida' && a.targetId === id)).toBe(true);
  });

  it('PATCH de una opinión inexistente da 404', async () => {
    const jar = await superAdmin();
    const res = await inject(app, {
      method: 'PATCH',
      url: `/v1/superadmin/opiniones/${randomUUID()}`,
      cookie: jar,
      payload: { leida: true },
    });
    expect(res.statusCode).toBe(404);
  });
});
