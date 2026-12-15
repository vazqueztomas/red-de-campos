import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { campos } from '../../src/db/schema';
import { AppError } from '../../src/http/errors';
import { type Action, authorize, getActiveRole } from '../../src/modules/access/authorize';
import { addMember, createUser, ensureGeo, GEO, type TestUser } from '../factories';
import { buildTestApp, resetDb } from '../helpers';

type App = Awaited<ReturnType<typeof buildTestApp>>;
let app: App;
let owner: TestUser;
let campoId: string;

async function insertCampo(a: App, createdBy: string) {
  await ensureGeo(a);
  const [c] = await a.db
    .insert(campos)
    .values({
      name: 'La Esperanza',
      countryCode: 'AR',
      area1Id: GEO.buenosAires,
      area2Id: GEO.pergamino,
      localidad: 'Pergamino',
      location: { type: 'Point', coordinates: [-60.5, -33.9] },
      locationPublic: { type: 'Point', coordinates: [-60.51, -33.91] },
      superficieHa: 100,
      createdBy,
    })
    .returning();
  return c!;
}

beforeAll(async () => {
  app = await buildTestApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDb(app.db);
  owner = await createUser(app);
  campoId = (await insertCampo(app, owner.id)).id;
});

const ACTIONS: Action[] = [
  'campo.read_full',
  'campo.write_data',
  'novedad.create',
  'campo.edit',
  'campo.manage_access',
  'campo.delete',
  'visita.create',
  'visita.read_all',
  'campo.export',
];

// Sección 5 del diseño. true = permitido.
const MATRIX: Record<string, Record<Action, boolean>> = {
  responsable: {
    'visita.create': true,
    'visita.read_all': true,
    'campo.read_full': true,
    'campo.write_data': true,
    'novedad.create': true,
    'campo.edit': true,
    'campo.manage_access': true,
    'campo.delete': true,
    'campo.export': true,
  },
  editor: {
    'visita.create': true,
    'visita.read_all': true,
    'campo.read_full': true,
    'campo.write_data': true,
    'novedad.create': true,
    'campo.edit': false,
    'campo.manage_access': false,
    'campo.delete': false,
    'campo.export': false,
  },
  lector: {
    'visita.create': true,
    'visita.read_all': false,
    'campo.read_full': true,
    'campo.write_data': false,
    'novedad.create': true,
    'campo.edit': false,
    'campo.manage_access': false,
    'campo.delete': false,
    'campo.export': false,
  },
  'sin acceso': {
    'visita.create': false,
    'visita.read_all': false,
    'campo.read_full': false,
    'campo.write_data': false,
    'novedad.create': false,
    'campo.edit': false,
    'campo.manage_access': false,
    'campo.delete': false,
    'campo.export': false,
  },
  'acceso vencido': {
    'visita.create': false,
    'visita.read_all': false,
    'campo.read_full': false,
    'campo.write_data': false,
    'novedad.create': false,
    'campo.edit': false,
    'campo.manage_access': false,
    'campo.delete': false,
    'campo.export': false,
  },
};

async function userWith(kind: string): Promise<TestUser> {
  const u = await createUser(app);
  const campo = { id: campoId };
  const past = new Date(Date.now() - 60_000);
  if (kind === 'acceso vencido') await addMember(app, campo, u, 'responsable', past);
  else if (kind !== 'sin acceso') await addMember(app, campo, u, kind as 'editor', null);
  return u;
}

const CASES = Object.entries(MATRIX).flatMap(([kind, row]) =>
  ACTIONS.map((action) => ({ kind, action, allowed: row[action] })),
);

describe('authorize: matriz de permisos (sección 5 del diseño)', () => {
  it.each(CASES)('$kind · $action → $allowed', async ({ kind, action, allowed }) => {
    const u = await userWith(kind);
    const result = authorize(app.db, u.id, campoId, action);
    if (allowed) {
      await expect(result).resolves.toBe(kind);
    } else {
      await expect(result).rejects.toMatchObject({ code: 'forbidden', status: 403 });
    }
  });

  it('devuelve AppError', async () => {
    const u = await userWith('sin acceso');
    await expect(authorize(app.db, u.id, campoId, 'campo.edit')).rejects.toBeInstanceOf(AppError);
  });

  it('campo inexistente → 404 not_found', async () => {
    await expect(
      authorize(app.db, owner.id, '00000000-0000-4000-8000-000000000000', 'campo.read_full'),
    ).rejects.toMatchObject({ code: 'not_found', status: 404 });
  });

  it('campo borrado (soft delete) → 404 not_found, aun para el responsable', async () => {
    await addMember(app, { id: campoId }, owner, 'responsable');
    await app.db.update(campos).set({ deletedAt: new Date() });
    await expect(authorize(app.db, owner.id, campoId, 'campo.read_full')).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('un acceso con vencimiento futuro sigue vigente', async () => {
    const u = await createUser(app);
    await addMember(app, { id: campoId }, u, 'lector', new Date(Date.now() + 86_400_000));
    await expect(authorize(app.db, u.id, campoId, 'campo.read_full')).resolves.toBe('lector');
  });

  it('el parámetro now permite evaluar el vencimiento con el reloj inyectado', async () => {
    const u = await createUser(app);
    const expires = new Date('2026-12-31T00:00:00Z');
    await addMember(app, { id: campoId }, u, 'lector', expires);
    expect(await getActiveRole(app.db, u.id, campoId, new Date('2026-12-30T00:00:00Z'))).toBe(
      'lector',
    );
    expect(await getActiveRole(app.db, u.id, campoId, new Date('2027-01-01T00:00:00Z'))).toBeNull();
  });
});

describe('getActiveRole', () => {
  it('null sin membership', async () => {
    const u = await createUser(app);
    expect(await getActiveRole(app.db, u.id, campoId)).toBeNull();
  });
});
