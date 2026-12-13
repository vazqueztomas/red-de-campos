import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { consents } from '../../src/db/schema';
import { createUser, inject, loginAs } from '../factories';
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
  clock.set('2026-12-13T12:00:00Z');
});

const get = (cookie?: string) => inject(app, { method: 'GET', url: '/v1/me', cookie });
const patch = (payload: object, cookie?: string) =>
  inject(app, { method: 'PATCH', url: '/v1/me', payload, cookie });

describe('GET /v1/me', () => {
  it('401 sin cookie', async () => {
    const res = await get();
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('unauthorized');
  });

  it('devuelve el usuario sin password_hash', async () => {
    const u = await createUser(app, { nombre: 'Ana', actividad: 'agronomo' });
    const res = await get(await loginAs(app, u));
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({
      id: u.id,
      email: u.email,
      nombre: 'Ana',
      actividad: 'agronomo',
      emailVerified: true,
      aggregateDataOk: false,
    });
    expect(JSON.stringify(res.json())).not.toMatch(/passwordHash|password_hash|argon2/);
  });

  it('sesión vencida → 401', async () => {
    const u = await createUser(app);
    const cookie = await loginAs(app, u);
    clock.advance(30 * 86400_000 + 1000);
    expect((await get(cookie)).statusCode).toBe(401);
  });

  it('la cookie devuelta por el registro autentica', async () => {
    const reg = await inject(app, {
      method: 'POST',
      url: '/v1/auth/register',
      remoteAddress: '10.3.0.1',
      payload: {
        email: 'nueva@test.com',
        password: 'una-clave-larga-123',
        nombre: 'Nueva',
        actividad: 'otro',
        acceptTerms: true,
      },
    });
    const sid = reg.cookies.find((c) => c.name === 'sid')!.value;
    const res = await get(`sid=${sid}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe('nueva@test.com');
  });
});

describe('PATCH /v1/me', () => {
  it('401 sin sesión', async () => {
    expect((await patch({ nombre: 'X' })).statusCode).toBe(401);
  });

  it('cambia nombre, teléfono, actividad y empresa', async () => {
    const u = await createUser(app);
    const res = await patch(
      {
        nombre: '  Beto  ',
        telefono: '11 5555-0000',
        actividad: 'contratista',
        empresa: 'Agro SA',
      },
      await loginAs(app, u),
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({
      nombre: 'Beto',
      telefono: '11 5555-0000',
      actividad: 'contratista',
      empresa: 'Agro SA',
    });
  });

  it('permite borrar teléfono y empresa con null', async () => {
    const u = await createUser(app);
    const cookie = await loginAs(app, u);
    await patch({ telefono: '123', empresa: 'X' }, cookie);
    const res = await patch({ telefono: null, empresa: null }, cookie);
    expect(res.json().user.telefono).toBeNull();
    expect(res.json().user.empresa).toBeNull();
  });

  it('aggregateDataOk crea una fila nueva en consents con la terms_version actual', async () => {
    const u = await createUser(app);
    const cookie = await loginAs(app, u);
    clock.advance(1000);
    const res = await patch({ aggregateDataOk: true }, cookie);
    expect(res.json().user.aggregateDataOk).toBe(true);
    const rows = await app.db.select().from(consents).where(eq(consents.userId, u.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      aggregateDataOk: true,
      termsVersion: app.config.TERMS_VERSION,
    });

    clock.advance(1000);
    await patch({ aggregateDataOk: false }, cookie);
    expect(await app.db.select().from(consents).where(eq(consents.userId, u.id))).toHaveLength(2);
    expect((await get(cookie)).json().user.aggregateDataOk).toBe(false);
  });

  it('no puede cambiar email, isAdmin ni emailVerifiedAt', async () => {
    const u = await createUser(app);
    const res = await patch(
      { email: 'otro@test.com', isAdmin: true, nombre: 'Z' },
      await loginAs(app, u),
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe(u.email);
    expect(res.json().user.isAdmin).toBe(false);
  });

  it('400 con body vacío o actividad inválida', async () => {
    const cookie = await loginAs(app, await createUser(app));
    expect((await patch({}, cookie)).statusCode).toBe(400);
    expect((await patch({ actividad: 'rey' }, cookie)).statusCode).toBe(400);
  });
});
