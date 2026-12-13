import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CONTACTO_MAX_POR_HORA } from '../../src/modules/campos/routes';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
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

const TEL = '+54 9 2477 555000';

async function setup(contactoVisibilidad: 'nadie' | 'miembros' | 'cuentas') {
  const owner = await createUser(app, { nombre: 'Rosa' });
  const campo = await createCampo(app, owner, {
    name: 'La Unión',
    contacto: { nombre: 'Capataz', telefono: TEL },
    contactoVisibilidad,
  });
  const stranger = await createUser(app, { nombre: 'Ajeno' });
  const lector = await createUser(app, { nombre: 'Lector' });
  await addMember(app, campo, lector, 'lector');
  return {
    campo,
    owner: await loginAs(app, owner),
    stranger: await loginAs(app, stranger),
    lector: await loginAs(app, lector),
  };
}

const get = (id: string, cookie: string, path = '/contacto') =>
  inject(app, { method: 'GET', url: `/v1/campos/${id}${path}`, cookie });

describe('contacto del campo', () => {
  it('miembros (default): el miembro lo ve en la ficha y por endpoint; el ajeno no', async () => {
    const s = await setup('miembros');
    expect((await get(s.campo.id, s.lector, '')).json().contactoTelefono).toBe(TEL);
    expect((await get(s.campo.id, s.lector)).json()).toEqual({ nombre: 'Capataz', telefono: TEL });

    const pub = await get(s.campo.id, s.stranger, '');
    expect(pub.json().contactoDisponible).toBe(false);
    expect(pub.body).not.toContain('555000');
    const res = await get(s.campo.id, s.stranger);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('contacto_no_disponible');
  });

  it('cuentas: la ficha pública avisa sin el número y el número sale solo pidiéndolo', async () => {
    const s = await setup('cuentas');
    const pub = await get(s.campo.id, s.stranger, '');
    expect(pub.json().contactoDisponible).toBe(true);
    expect(pub.body).not.toContain('555000');
    const res = await get(s.campo.id, s.stranger);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ nombre: 'Capataz', telefono: TEL });

    // La búsqueda nunca lo lleva.
    const search = await inject(app, {
      method: 'GET',
      url: '/v1/search/campos',
      query: { q: 'union' } as never,
      cookie: s.stranger,
    });
    expect(search.json().items).toHaveLength(1);
    expect(search.body).not.toContain('555000');
    expect(search.body).not.toContain('contactoDisponible');
  });

  it('nadie: solo el responsable; los miembros no lo ven ni en la ficha', async () => {
    const s = await setup('nadie');
    expect((await get(s.campo.id, s.owner)).statusCode).toBe(200);
    expect((await get(s.campo.id, s.lector)).statusCode).toBe(403);
    const ficha = await get(s.campo.id, s.lector, '/ficha');
    expect(ficha.statusCode).toBe(200);
    expect(ficha.body).not.toContain('555000');
    expect(ficha.json().campo.contactoVisibilidad).toBe('nadie');
  });

  it('sin teléfono no hay contacto que mostrar', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner, { contactoVisibilidad: 'cuentas' });
    const other = await loginAs(app, await createUser(app));
    expect((await get(campo.id, other, '')).json().contactoDisponible).toBe(false);
    expect((await get(campo.id, other)).statusCode).toBe(403);
  });

  it('el responsable lo cambia con PATCH', async () => {
    const s = await setup('miembros');
    const res = await inject(app, {
      method: 'PATCH',
      url: `/v1/campos/${s.campo.id}`,
      payload: { contactoVisibilidad: 'cuentas' },
      cookie: s.owner,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().contactoVisibilidad).toBe('cuentas');
    expect((await get(s.campo.id, s.stranger)).statusCode).toBe(200);
    const bad = await inject(app, {
      method: 'PATCH',
      url: `/v1/campos/${s.campo.id}`,
      payload: { contactoVisibilidad: 'todos' },
      cookie: s.owner,
    });
    expect(bad.statusCode).toBe(400);
  });

  it('límite por hora para quien no es miembro (contra juntar números)', async () => {
    const s = await setup('cuentas');
    for (let i = 0; i < CONTACTO_MAX_POR_HORA; i++) {
      expect((await get(s.campo.id, s.stranger)).statusCode).toBe(200);
    }
    const over = await get(s.campo.id, s.stranger);
    expect(over.statusCode).toBe(429);
    // Los miembros no cuentan contra el límite.
    expect((await get(s.campo.id, s.lector)).statusCode).toBe(200);
    clock.advance(60 * 60 * 1000 + 1);
    expect((await get(s.campo.id, s.stranger)).statusCode).toBe(200);
  });
});
