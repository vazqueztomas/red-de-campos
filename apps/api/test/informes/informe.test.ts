import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { lotes, usageEvents } from '../../src/db/schema';
import { rangoDeCampana } from '../../src/modules/informes/data';
import { limpiar } from '../../src/modules/informes/pdf';
import { buildZip, crc32 } from '../../src/modules/informes/zip';
import { addMember, createCampo, createUser, inject, loginAs } from '../factories';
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
});

type U = Parameters<typeof loginAs>[1];
async function informe(user: U, id: string, qs = '') {
  return inject(app, {
    method: 'GET',
    url: `/v1/campos/${id}/informe${qs}`,
    cookie: await loginAs(app, user),
  } as never);
}

async function setupConDatos() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  const cookie = await loginAs(app, owner);
  const call = (method: string, url: string, payload?: object) =>
    inject(app, { method, url: `/v1${url}`, payload, cookie } as never);
  const [lote] = await app.db.select().from(lotes).where(eq(lotes.campoId, campo.id));
  const hoy = app.clock.now().toISOString().slice(0, 10);
  const campana = (await call('GET', `/campos/${campo.id}/ficha`)).json().acumulados
    .campanaActual as string;
  await call('POST', `/lotes/${lote!.id}/cultivos`, { campana, cultivo: 'soja' });
  await call('POST', `/campos/${campo.id}/analisis-suelo`, {
    loteId: lote!.id,
    fecha: hoy,
    ph: 6.4,
  });
  await call('PUT', `/campos/${campo.id}/lluvias/${randomUUID()}`, {
    fecha: hoy,
    mm: 12,
    nota: '=HYPERLINK("x")',
  });
  await call('POST', `/campos/${campo.id}/novedades`, { fecha: hoy, texto: 'Sembramos 😀' });
  return { owner, campo };
}

describe('GET /campos/:id/informe', () => {
  it('el responsable descarga el PDF con todas las secciones y queda registrado', async () => {
    const { owner, campo } = await setupConDatos();
    const res = await informe(owner, campo.id);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(
      /attachment; filename="tranquera-informe-.*\.pdf"/,
    );
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    // `track` no bloquea la respuesta: se espera a que el evento se escriba.
    await vi.waitFor(async () => {
      const ev = await app.db
        .select()
        .from(usageEvents)
        .where(eq(usageEvents.type, 'informe_export'));
      expect(ev).toHaveLength(1);
    });
  });

  it('editor, lector, sin acceso y acceso vencido reciben 403', async () => {
    const { campo } = await setupConDatos();
    const editor = await createUser(app);
    const lector = await createUser(app);
    const vencido = await createUser(app);
    const extra = await createUser(app);
    await addMember(app, campo, editor, 'editor');
    await addMember(app, campo, lector, 'lector');
    await addMember(app, campo, vencido, 'lector', new Date(app.clock.now().getTime() - 1000));
    for (const u of [editor, lector, vencido, extra]) {
      expect((await informe(u, campo.id)).statusCode).toBe(403);
    }
  });

  it('sin sesión 401 y campo inexistente 404', async () => {
    const { owner, campo } = await setupConDatos();
    const anon = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/informe`,
    } as never);
    expect(anon.statusCode).toBe(401);
    expect((await informe(owner, randomUUID())).statusCode).toBe(404);
  });

  it('una sección en CSV devuelve el CSV con BOM y neutraliza fórmulas', async () => {
    const { owner, campo } = await setupConDatos();
    const res = await informe(owner, campo.id, '?formato=csv&secciones=lluvias');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(/lluvias\.csv"/);
    expect(res.body.startsWith('﻿fecha,pluviometro,mm,nota')).toBe(true);
    expect(res.body).toContain(',12,"\'=HYPERLINK');
    expect(res.body).not.toContain('latitude');
  });

  it('varias secciones en CSV devuelven un ZIP válido', async () => {
    const { owner, campo } = await setupConDatos();
    const res = await informe(owner, campo.id, '?formato=csv');
    expect(res.headers['content-type']).toBe('application/zip');
    const buf = res.rawPayload;
    expect(buf.readUInt32LE(0)).toBe(0x04034b50);
    const text = buf.toString('utf8');
    for (const n of ['lluvias.csv', 'cultivos.csv', 'suelo.csv', 'novedades.csv']) {
      expect(text).toContain(n);
    }
    expect(text).toContain('soja');
    expect(text).toContain('Sembramos');
  });

  it('el período filtra: una campaña pasada no trae lo de hoy', async () => {
    const { owner, campo } = await setupConDatos();
    const res = await informe(
      owner,
      campo.id,
      '?formato=csv&secciones=lluvias&desde=2000-01-01&hasta=2000-12-31',
    );
    expect(res.body.trim().split('\r\n')).toHaveLength(1); // solo el encabezado
  });

  it('campana=anterior y campana=actual se resuelven en el servidor', async () => {
    const { owner, campo } = await setupConDatos();
    for (const c of ['actual', 'anterior']) {
      const res = await informe(owner, campo.id, `?formato=csv&secciones=cultivos&campana=${c}`);
      expect(res.statusCode).toBe(200);
    }
    // Lo cargado hoy es de la campaña actual, no de la anterior.
    const ant = await informe(owner, campo.id, '?formato=csv&secciones=cultivos&campana=anterior');
    expect(ant.body.trim().split('\r\n')).toHaveLength(1);
  });

  it('valida parámetros: sección inválida, período incompleto o invertido → 400', async () => {
    const { owner, campo } = await setupConDatos();
    for (const qs of [
      '?secciones=ubicacion',
      '?desde=2026-01-01',
      '?desde=2026-02-01&hasta=2026-01-01',
      '?formato=docx',
      '?campana=2020',
    ]) {
      expect((await informe(owner, campo.id, qs)).statusCode).toBe(400);
    }
  });
});

describe('helpers', () => {
  it('rangoDeCampana', () => {
    expect(rangoDeCampana('2025/26', 7)).toEqual({ desde: '2025-07-01', hasta: '2026-06-30' });
    expect(rangoDeCampana('2026', 1)).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' });
  });

  it('limpiar reemplaza lo que Helvetica no puede dibujar', () => {
    expect(limpiar('Año 😀 “ok”\r\nsí')).toBe('Año ? “ok”\nsí');
  });

  it('crc32 y zip', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
    const z = buildZip(
      [{ name: 'a.csv', data: Buffer.from('x') }],
      new Date('2026-12-15T10:00:00Z'),
    );
    expect(z.readUInt32LE(z.length - 22)).toBe(0x06054b50);
  });
});
