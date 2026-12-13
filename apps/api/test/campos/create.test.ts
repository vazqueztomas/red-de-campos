import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campoMembers, campos, lotes } from '../../src/db/schema';
import { createCampo, createUser, ensureGeo, GEO, inject, loginAs } from '../factories';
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

const body = (over: Record<string, unknown> = {}) => ({
  name: 'La Esperanza',
  countryCode: 'AR',
  area1Id: GEO.buenosAires,
  area2Id: GEO.pergamino,
  localidad: 'Pergamino',
  location: { lat: -33.89, lng: -60.57 },
  superficieHa: 250,
  showResponsableName: true,
  hidden: false,
  modoLotes: false,
  ...over,
});

async function post(user: Parameters<typeof loginAs>[1] | null, payload: unknown) {
  return inject(app, {
    method: 'POST',
    url: '/v1/campos',
    payload: payload as object,
    ...(user ? { cookie: await loginAs(app, user) } : {}),
  });
}

describe('POST /v1/campos', () => {
  it('201: crea campo, lote default y membership responsable en una transacción', async () => {
    const user = await createUser(app);
    const res = await post(user, body());
    expect(res.statusCode).toBe(201);
    const json = res.json();
    expect(json.name).toBe('La Esperanza');
    expect(json.location).toEqual({ lat: -33.89, lng: -60.57 });

    const [lote] = await app.db.select().from(lotes).where(eq(lotes.campoId, json.id));
    expect(lote).toMatchObject({ name: 'Lote único', isDefault: true, superficieHa: 250 });
    const members = await app.db
      .select()
      .from(campoMembers)
      .where(eq(campoMembers.campoId, json.id));
    expect(members).toMatchObject([{ userId: user.id, role: 'responsable', expiresAt: null }]);
  });

  it('location_public queda entre 1000 y 3000 m de location', async () => {
    const user = await createUser(app);
    for (let i = 0; i < 10; i++) await post(user, body({ name: `Campo ${i}` }));
    const { rows } = await app.db.execute<{ d: number }>(
      sql`SELECT ST_Distance(location, location_public) AS d FROM campos`,
    );
    expect(rows).toHaveLength(10);
    for (const r of rows) {
      expect(Number(r.d)).toBeGreaterThanOrEqual(1000);
      expect(Number(r.d)).toBeLessThanOrEqual(3000);
    }
  });

  it('en los extremos del rng sigue entre 1000 y 3000 m (distancia esferoidal)', async () => {
    const user = await createUser(app);
    for (const r of [0, 0.25, 0.5, 0.75, 0.999999]) {
      await createCampo(app, user, {}, () => r);
    }
    const { rows } = await app.db.execute<{ d: number }>(
      sql`SELECT ST_Distance(location, location_public) AS d FROM campos`,
    );
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(Number(r.d)).toBeGreaterThanOrEqual(1000);
      expect(Number(r.d)).toBeLessThanOrEqual(3000);
    }
  });

  it('guarda los flags y los datos opcionales', async () => {
    const user = await createUser(app);
    const res = await post(
      user,
      body({
        hidden: true,
        modoLotes: true,
        comoLlegar: 'Ruta 8',
        contacto: { nombre: 'Juan', telefono: '+54 9 11' },
      }),
    );
    const [c] = await app.db.select().from(campos).where(eq(campos.id, res.json().id));
    expect(c).toMatchObject({
      hidden: true,
      modoLotes: true,
      comoLlegar: 'Ruta 8',
      contactoNombre: 'Juan',
      contactoTelefono: '+54 9 11',
      createdBy: user.id,
      deletedAt: null,
    });
  });

  it('sin sesión → 401', async () => {
    const res = await post(null, body());
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('unauthorized');
  });

  it('email sin verificar → 403 email_not_verified y no crea nada', async () => {
    const user = await createUser(app, { verified: false });
    const res = await post(user, body());
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('email_not_verified');
    expect(await app.db.select().from(campos)).toHaveLength(0);
  });

  it('coordenadas fuera del país → 400', async () => {
    const user = await createUser(app);
    const res = await post(user, body({ location: { lat: 40.4, lng: -3.7 } })); // Madrid
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('location_out_of_country');
  });

  it('area2Id que no es hijo de area1Id → 400', async () => {
    const user = await createUser(app);
    const res = await post(user, body({ area2Id: GEO.cordobaCapital }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_area');
  });

  it('area1Id de otro país → 400', async () => {
    const user = await createUser(app);
    const res = await post(user, body({ countryCode: 'UY', location: { lat: -34.9, lng: -56.2 } }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_area');
  });

  it('país inexistente → 400', async () => {
    const user = await createUser(app);
    const res = await post(user, body({ countryCode: 'ZZ' }));
    expect(res.statusCode).toBe(400);
  });

  it('area2Id inexistente → 400 invalid_area', async () => {
    const user = await createUser(app);
    const res = await post(user, body({ area2Id: '99999999-9999-4999-8999-999999999999' }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('invalid_area');
  });

  it('validación Zod: nombre vacío y superficie negativa → 400 validation_error', async () => {
    const user = await createUser(app);
    const res = await post(user, body({ name: '', superficieHa: -1 }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('validation_error');
  });
});

describe('factory createCampo', () => {
  it('usa el mismo service: deja el lote default y el responsable', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner, { name: 'Don Pedro' });
    expect(campo.name).toBe('Don Pedro');
    const [lote] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
    expect(lote?.isDefault).toBe(true);
    const [m] = await app.db.select().from(campoMembers).where(eq(campoMembers.campoId, campo.id));
    expect(m).toMatchObject({ userId: owner.id, role: 'responsable' });
  });
});
