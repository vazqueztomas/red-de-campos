import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notifications } from '../../src/db/schema';
import { runResumenSemanalAvisos } from '../../src/modules/resumen-semanal/avisos';
import {
  lunesDe,
  resolverSemana,
  ultimaSemanaCompleta,
  ultimasSemanas,
} from '../../src/modules/resumen-semanal/service';
import { addMember, createCampo, createUser, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

// Martes 2026-12-22 (semana anterior: lunes 14 a domingo 20).
const clock = createTestClock('2026-12-22T15:00:00Z');
let app: Awaited<ReturnType<typeof buildTestApp>>;
beforeAll(async () => {
  app = await buildTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  clock.set('2026-12-22T15:00:00Z');
  await resetDb(app.db);
});

type U = Parameters<typeof loginAs>[1];
async function call(user: U, method: string, url: string, payload?: object) {
  return inject(app, {
    method,
    url: `/v1${url}`,
    payload,
    cookie: await loginAs(app, user),
  } as never);
}

describe('semanas', () => {
  it('calcula lunes a domingo y la última semana completa', () => {
    expect(lunesDe('2026-12-20')).toBe('2026-12-14'); // domingo
    expect(lunesDe('2026-12-21')).toBe('2026-12-21'); // lunes
    const s = ultimaSemanaCompleta(new Date('2026-12-22T15:00:00Z'));
    expect(s).toEqual({ desde: '2026-12-14', hasta: '2026-12-20', completa: true });
    const todas = ultimasSemanas(new Date('2026-12-22T15:00:00Z'));
    expect(todas).toHaveLength(8);
    expect(todas[0]).toEqual({ desde: '2026-12-21', hasta: '2026-12-22', completa: false });
  });

  it('valida el parámetro semana', () => {
    const now = new Date('2026-12-22T15:00:00Z');
    expect(resolverSemana('2026-12-14', now).hasta).toBe('2026-12-20');
    expect(() => resolverSemana('2026-12-15', now)).toThrow(); // no es lunes
    expect(() => resolverSemana('2027-01-04', now)).toThrow(); // futuro
    expect(() => resolverSemana('2025-01-06', now)).toThrow(); // muy vieja
  });
});

describe('resumen semanal', () => {
  it('el responsable lista las semanas y baja el PDF; los demás no', async () => {
    const owner = await createUser(app);
    const campo = await createCampo(app, owner);
    await call(owner, 'PUT', `/campos/${campo.id}/lluvias/${randomUUID()}`, {
      fecha: '2026-12-16',
      mm: 12.5,
    });
    await call(owner, 'POST', `/campos/${campo.id}/novedades`, {
      fecha: '2026-12-17',
      texto: 'Camino cortado',
    });

    const lista = await call(owner, 'GET', `/campos/${campo.id}/resumen-semanal/semanas`);
    expect(lista.statusCode).toBe(200);
    const semanas = lista.json().semanas as { desde: string; mm: number; novedades: number }[];
    expect(semanas).toHaveLength(8);
    const s = semanas.find((x) => x.desde === '2026-12-14')!;
    expect(s.mm).toBe(12.5);
    expect(s.novedades).toBe(1);

    const pdf = await call(owner, 'GET', `/campos/${campo.id}/resumen-semanal?semana=2026-12-14`);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('resumen-semanal');
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');

    const sinParam = await call(owner, 'GET', `/campos/${campo.id}/resumen-semanal`);
    expect(sinParam.statusCode).toBe(200);
    const mala = await call(owner, 'GET', `/campos/${campo.id}/resumen-semanal?semana=2026-12-15`);
    expect(mala.statusCode).toBe(400);

    const lector = await createUser(app);
    await addMember(app, campo, lector, 'lector');
    expect((await call(lector, 'GET', `/campos/${campo.id}/resumen-semanal`)).statusCode).toBe(403);
    const ajeno = await createUser(app);
    expect(
      (await call(ajeno, 'GET', `/campos/${campo.id}/resumen-semanal/semanas`)).statusCode,
    ).toBe(403);
  });

  it('avisa al responsable el lunes/martes si hubo datos, una sola vez por semana', async () => {
    const owner = await createUser(app);
    const vacio = await createCampo(app, owner);
    const campo = await createCampo(app, owner);
    const editor = await createUser(app);
    await addMember(app, campo, editor, 'editor');
    await call(owner, 'PUT', `/campos/${campo.id}/lluvias/${randomUUID()}`, {
      fecha: '2026-12-16',
      mm: 8,
    });

    clock.set('2026-12-24T15:00:00Z'); // jueves: no corre
    expect((await runResumenSemanalAvisos(app)).notified).toBe(0);

    clock.set('2026-12-22T15:00:00Z'); // martes
    expect((await runResumenSemanalAvisos(app)).notified).toBe(1);
    expect((await runResumenSemanalAvisos(app)).notified).toBe(0);
    const rows = await app.db
      .select()
      .from(notifications)
      .where(eq(notifications.type, 'resumen_semanal'));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.userId).toBe(owner.id);
    expect(rows[0]!.type).toBe('resumen_semanal');
    expect(rows[0]!.payload).toMatchObject({ campoId: campo.id, semana: '2026-12-14', mm: 8 });
    expect(rows.some((r) => (r.payload as { campoId: string }).campoId === vacio.id)).toBe(false);
  });
});
