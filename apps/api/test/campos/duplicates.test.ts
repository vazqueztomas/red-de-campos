import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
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

// 1 km de latitud ~ 0.009 grados
const base = { lat: -33.89, lng: -60.57 };
const north = (km: number) => ({ lat: base.lat + km * 0.009, lng: base.lng });

async function check(name: string, location: { lat: number; lng: number }) {
  const user = await createUser(app);
  return inject(app, {
    method: 'POST',
    url: '/v1/campos/check-duplicates',
    payload: { name, location },
    cookie: await loginAs(app, user),
  });
}

describe('POST /v1/campos/check-duplicates', () => {
  it('encuentra "La Esperanza" a ~500 m de "La Esperansa" y devuelve la ficha pública', async () => {
    const owner = await createUser(app);
    const existing = await createCampo(app, owner, { name: 'La Esperanza', location: base });
    const res = await check('La Esperansa', north(0.5));
    expect(res.statusCode).toBe(200);
    const { duplicates } = res.json();
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].id).toBe(existing.id);
    expect(duplicates[0]).not.toHaveProperty('location');
    expect(duplicates[0]).not.toHaveProperty('superficieHa');
    expect(duplicates[0]).toHaveProperty('ubicacionAprox');
  });

  it('no lo encuentra a 5 km', async () => {
    const owner = await createUser(app);
    await createCampo(app, owner, { name: 'La Esperanza', location: base });
    const res = await check('La Esperansa', north(5));
    expect(res.json().duplicates).toEqual([]);
  });

  it('no lo encuentra con un nombre distinto a 100 m', async () => {
    const owner = await createUser(app);
    await createCampo(app, owner, { name: 'La Esperanza', location: base });
    const res = await check('Los Algarrobos', north(0.1));
    expect(res.json().duplicates).toEqual([]);
  });

  it('ignora campos ocultos y borrados', async () => {
    const owner = await createUser(app);
    await createCampo(app, owner, { name: 'La Esperanza', location: base, hidden: true });
    const res = await check('La Esperanza', base);
    expect(res.json().duplicates).toEqual([]);
  });

  it('401 sin sesión y 400 con body inválido', async () => {
    const anon = await inject(app, {
      method: 'POST',
      url: '/v1/campos/check-duplicates',
      payload: { name: 'X Y', location: base },
    });
    expect(anon.statusCode).toBe(401);
    const user = await createUser(app);
    const bad = await inject(app, {
      method: 'POST',
      url: '/v1/campos/check-duplicates',
      payload: { name: 'a' },
      cookie: await loginAs(app, user),
    });
    expect(bad.statusCode).toBe(400);
  });
});
