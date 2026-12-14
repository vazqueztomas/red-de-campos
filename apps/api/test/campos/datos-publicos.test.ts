import { randomUUID } from 'node:crypto';
import { campanaDe } from '@campos/shared/campana';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cultivosCampana, lotes } from '../../src/db/schema';
import { getCampaignStartMonth } from '../../src/modules/lluvias/acumulados';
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

async function setup(
  datosPublicos?: 'nada' | 'lluvias' | 'basicos',
  extra: object = {},
  conLluvias = true,
) {
  const owner = await createUser(app, { nombre: 'Rosa' });
  const campo = await createCampo(app, owner, {
    name: 'La Unión',
    ...(datosPublicos ? { datosPublicos } : {}),
    ...extra,
  });
  const stranger = await createUser(app, { nombre: 'Ajeno' });
  const ownerCookie = await loginAs(app, owner);
  for (const [fecha, mm] of conLluvias
    ? ([
        ['2026-12-01', 20],
        ['2026-12-05', 35.5],
      ] as const)
    : []) {
    const res = await inject(app, {
      method: 'PUT',
      url: `/v1/campos/${campo.id}/lluvias/${randomUUID()}`,
      payload: { fecha, mm, nota: 'nota privada' },
      cookie: ownerCookie,
    });
    expect(res.statusCode).toBe(200);
  }
  const [lote] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
  const campana = campanaDe(clock.now(), await getCampaignStartMonth(app.db, campo.id));
  await app.db.insert(cultivosCampana).values([
    { loteId: lote!.id, campana, cultivo: 'soja' },
    { loteId: lote!.id, campana, cultivo: 'maíz' },
    { loteId: lote!.id, campana: '2020/21', cultivo: 'trigo' },
  ]);
  return { campo, ownerCookie, stranger: await loginAs(app, stranger), campana };
}

const get = (id: string, cookie: string, path = '/publico') =>
  inject(app, { method: 'GET', url: `/v1/campos/${id}${path}`, cookie });

describe('datos públicos configurables', () => {
  it('por defecto no se comparte nada: 403 y la ficha pública no ofrece datos', async () => {
    const s = await setup();
    const res = await get(s.campo.id, s.stranger);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('datos_no_publicos');
    expect((await get(s.campo.id, s.stranger, '')).json().datosPublicos).toBe('nada');
  });

  it('lluvias: acumulados y últimas lluvias, sin notas ni cultivos', async () => {
    const s = await setup('lluvias');
    const res = await get(s.campo.id, s.stranger);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.nivel).toBe('lluvias');
    expect(body.lluvias.actual.campana).toBe(s.campana);
    expect(body.lluvias.actual.total.mmTotal).toBe(55.5);
    expect(body.lluvias.actual.meses).toHaveLength(12);
    expect(body.lluvias.ultimas).toEqual([
      { fecha: '2026-12-05', mm: 35.5 },
      { fecha: '2026-12-01', mm: 20 },
    ]);
    expect(body.cultivos).toBeUndefined();
    expect(res.body).not.toContain('nota privada');
    expect(res.body).not.toContain('pluviometro');
  });

  it('con un solo pluviómetro con nombre muestra su total como del campo, sin el nombre', async () => {
    const s = await setup('lluvias', {}, false);
    const pluvio = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${s.campo.id}/pluviometros`,
      payload: { name: 'QA Casa' },
      cookie: s.ownerCookie,
    });
    expect(pluvio.statusCode).toBe(201);
    const put = await inject(app, {
      method: 'PUT',
      url: `/v1/campos/${s.campo.id}/lluvias/${randomUUID()}`,
      payload: { fecha: '2026-12-13', mm: 54, pluviometroId: pluvio.json().id },
      cookie: s.ownerCookie,
    });
    expect(put.statusCode).toBe(200);
    const res = await get(s.campo.id, s.stranger);
    expect(res.json().lluvias.actual.total.mmTotal).toBe(54);
    expect(res.json().lluvias.ultimas).toEqual([{ fecha: '2026-12-13', mm: 54 }]);
    expect(res.body).not.toContain('QA Casa');
  });

  it('basicos: suma los cultivos de la campaña actual sin repetir', async () => {
    const s = await setup('basicos');
    const body = (await get(s.campo.id, s.stranger)).json();
    expect(body.nivel).toBe('basicos');
    expect(body.cultivos).toEqual(['maíz', 'soja']);
  });

  it('el responsable lo cambia con PATCH y vuelve a cerrarlo', async () => {
    const s = await setup();
    const patch = (datosPublicos: string) =>
      inject(app, {
        method: 'PATCH',
        url: `/v1/campos/${s.campo.id}`,
        payload: { datosPublicos },
        cookie: s.ownerCookie,
      });
    expect((await patch('lluvias')).json().datosPublicos).toBe('lluvias');
    expect((await get(s.campo.id, s.stranger)).statusCode).toBe(200);
    await patch('nada');
    expect((await get(s.campo.id, s.stranger)).statusCode).toBe(403);
    expect((await patch('todo')).statusCode).toBe(400);
  });

  it('exige sesión, y un campo oculto no existe para quien no tiene acceso', async () => {
    const s = await setup('basicos', { hidden: true });
    expect(
      (await inject(app, { method: 'GET', url: `/v1/campos/${s.campo.id}/publico` })).statusCode,
    ).toBe(401);
    expect((await get(s.campo.id, s.stranger)).statusCode).toBe(404);
  });
});
