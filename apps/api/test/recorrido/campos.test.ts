import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lluvias, pluviometros } from '../../src/db/schema';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T15:00:00Z');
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

const get = (cookie: string, qs = '') =>
  inject(app, { method: 'GET', url: `/v1/me/recorrido/campos${qs}`, cookie });

describe('GET /me/recorrido/campos', () => {
  it('exige sesión', async () => {
    const res = await inject(app, { method: 'GET', url: '/v1/me/recorrido/campos' });
    expect(res.statusCode).toBe(401);
  });

  it('lista mis campos con la ubicación real y el rol, sin los ajenos', async () => {
    const owner = await createUser(app);
    const sampler = await createUser(app);
    const propio = await createCampo(app, sampler, { name: 'Propio' });
    const prestado = await createCampo(app, owner, { name: 'Prestado' });
    await createCampo(app, owner, { name: 'Ajeno' });
    await addMember(app, prestado, sampler, 'lector');

    const res = await get(await loginAs(app, sampler));
    expect(res.statusCode).toBe(200);
    const { items, dias } = res.json();
    expect(dias).toBe(5);
    expect(items.map((i: { name: string }) => i.name)).toEqual(['Prestado', 'Propio']);
    const p = items.find((i: { id: string }) => i.id === propio.id);
    expect(p.role).toBe('responsable');
    expect(typeof p.lat).toBe('number');
    expect(typeof p.lng).toBe('number');
    expect(p.lluviaMm).toBeNull();
    expect(items.find((i: { id: string }) => i.id === prestado.id).role).toBe('lector');
  });

  it('no incluye accesos vencidos', async () => {
    const owner = await createUser(app);
    const sampler = await createUser(app);
    const campo = await createCampo(app, owner);
    await addMember(app, campo, sampler, 'lector', new Date('2026-12-12T00:00:00Z'));
    const res = await get(await loginAs(app, sampler));
    expect(res.json().items).toEqual([]);
  });

  it('suma la lluvia de la ventana y promedia los pluviómetros de un mismo día', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    const [p1, p2] = await app.db
      .insert(pluviometros)
      .values([
        { campoId: campo.id, name: 'Norte' },
        { campoId: campo.id, name: 'Sur' },
      ])
      .returning();
    const fila = (fecha: string, mm: number, pluviometroId: string) => ({
      id: randomUUID(),
      campoId: campo.id,
      pluviometroId,
      fecha,
      mm,
    });
    await app.db.insert(lluvias).values([
      fila('2026-12-12', 10, p1!.id),
      fila('2026-12-12', 20, p2!.id), // promedio del día: 15
      fila('2026-12-10', 5, p1!.id),
      fila('2026-11-01', 80, p1!.id), // fuera de la ventana de 5 días
    ]);
    const cookie = await loginAs(app, owner);
    const { items } = (await get(cookie)).json();
    expect(items[0].lluviaMm).toBe(20);
    expect(items[0].ultimaLluvia).toBe('2026-12-12');
    const corta = (await get(cookie, '?dias=1')).json();
    expect(corta.items[0].lluviaMm).toBeNull();
  });

  it('rechaza una ventana fuera de rango', async () => {
    const u = await createUser(app);
    const res = await get(await loginAs(app, u), '?dias=99');
    expect(res.statusCode).toBe(400);
  });
});
