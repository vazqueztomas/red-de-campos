import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campoMembers } from '../../src/db/schema';
import { addMember, createCampo, createUser, ensureGeo, GEO, inject, loginAs } from '../factories';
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

async function call(
  user: { id: string } | null,
  method: 'GET' | 'PUT' | 'POST',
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

const perfil = (over: Record<string, unknown> = {}) => ({
  visible: true,
  tipo: 'muestreador',
  especialidades: ['Suelos', 'Plagas'],
  bio: 'Muestreo de suelo y monitoreo.',
  area1Id: GEO.buenosAires,
  area2Ids: [GEO.pergamino],
  ...over,
});

describe('perfil propio', () => {
  it('nace oculto y se guarda con opt-in', async () => {
    const u = await createUser(app, { nombre: 'Ana Muestreo' });
    expect((await call(null, 'GET', '/me/perfil-profesional')).statusCode).toBe(401);
    const vacio = (await call(u, 'GET', '/me/perfil-profesional')).json();
    expect(vacio.visible).toBe(false);
    const res = await call(u, 'PUT', '/me/perfil-profesional', perfil());
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      visible: true,
      area1Id: GEO.buenosAires,
      countryCode: 'AR',
    });
  });

  it('rechaza un partido que no es de la provincia', async () => {
    const u = await createUser(app);
    const res = await call(
      u,
      'PUT',
      '/me/perfil-profesional',
      perfil({ area2Ids: [GEO.cordobaCapital] }),
    );
    expect(res.statusCode).toBe(400);
  });
});

describe('directorio', () => {
  it('exige sesión y solo lista perfiles visibles de otras personas', async () => {
    const viewer = await createUser(app);
    const ana = await createUser(app, { nombre: 'Ana' });
    const beto = await createUser(app, { nombre: 'Beto' });
    await call(ana, 'PUT', '/me/perfil-profesional', perfil());
    await call(beto, 'PUT', '/me/perfil-profesional', perfil({ visible: false }));
    expect((await call(null, 'GET', '/profesionales')).statusCode).toBe(401);
    const lista = (await call(viewer, 'GET', '/profesionales')).json();
    expect(lista.profesionales.map((p: { nombre: string }) => p.nombre)).toEqual(['Ana']);
    expect((await call(viewer, 'GET', `/profesionales/${beto.id}`)).statusCode).toBe(404);
    expect((await call(ana, 'GET', '/profesionales')).json().profesionales).toHaveLength(0);
  });

  it('nunca expone email, teléfono ni nombres de campos ajenos; cuenta campos y partidos', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner, { name: 'El Secreto' });
    const ana = await createUser(app, { nombre: 'Ana' });
    await addMember(app, campo, ana, 'lector');
    await call(ana, 'PUT', '/me/perfil-profesional', perfil());
    const viewer = await createUser(app);
    const res = await call(viewer, 'GET', '/profesionales');
    const p = res.json().profesionales[0];
    expect(p.camposVisitados).toBe(1);
    expect(JSON.stringify(res.json())).not.toContain('El Secreto');
    expect(JSON.stringify(res.json())).not.toContain(ana.email);
    expect(p).not.toHaveProperty('email');
    expect(p).not.toHaveProperty('telefono');
  });

  it('filtra por texto, tipo y zona', async () => {
    const viewer = await createUser(app);
    const ana = await createUser(app, { nombre: 'Ana' });
    const carlos = await createUser(app, { nombre: 'Carlos' });
    await call(ana, 'PUT', '/me/perfil-profesional', perfil());
    await call(
      carlos,
      'PUT',
      '/me/perfil-profesional',
      perfil({ tipo: 'agronomo', especialidades: ['Maíz'], area1Id: GEO.cordoba, area2Ids: [] }),
    );
    const nombres = async (qs: string) =>
      (await call(viewer, 'GET', `/profesionales?${qs}`))
        .json()
        .profesionales.map((p: { nombre: string }) => p.nombre);
    expect(await nombres('')).toEqual(['Ana', 'Carlos']);
    expect(await nombres('q=maiz')).toEqual(['Carlos']);
    expect(await nombres('tipo=agronomo')).toEqual(['Carlos']);
    expect(await nombres(`area1Id=${GEO.buenosAires}`)).toEqual(['Ana']);
    expect(await nombres(`area2Id=${GEO.pergamino}`)).toEqual(['Ana']);
  });

  it('no mezcla cuentas demo con reales', async () => {
    const real = await createUser(app, { nombre: 'Real' });
    const demo = await createUser(app, { nombre: 'Demo', email: 'x@demo.tranquera.invalid' });
    await call(demo, 'PUT', '/me/perfil-profesional', perfil());
    expect((await call(real, 'GET', '/profesionales')).json().profesionales).toHaveLength(0);
  });
});

describe('invitar a mi campo', () => {
  it('el responsable da acceso a un profesional visible', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const ana = await createUser(app, { nombre: 'Ana' });
    await call(ana, 'PUT', '/me/perfil-profesional', perfil());
    const res = await call(owner, 'POST', `/profesionales/${ana.id}/invitar`, {
      campoId: campo.id,
      role: 'lector',
      accessDays: 7,
    });
    expect(res.statusCode).toBe(201);
    const rows = await app.db.select().from(campoMembers);
    const m = rows.find((r) => r.userId === ana.id);
    expect(m?.role).toBe('lector');
    expect(m?.expiresAt).not.toBeNull();
  });

  it('403 si no es responsable del campo, 404 si el perfil está oculto, 400 con rol responsable', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const otro = await createUser(app);
    const ana = await createUser(app);
    const oculto = await createUser(app);
    await call(ana, 'PUT', '/me/perfil-profesional', perfil());
    const body = { campoId: campo.id };
    expect((await call(otro, 'POST', `/profesionales/${ana.id}/invitar`, body)).statusCode).toBe(
      403,
    );
    expect(
      (await call(owner, 'POST', `/profesionales/${oculto.id}/invitar`, body)).statusCode,
    ).toBe(404);
    expect(
      (
        await call(owner, 'POST', `/profesionales/${ana.id}/invitar`, {
          ...body,
          role: 'responsable',
        })
      ).statusCode,
    ).toBe(400);
  });
});
