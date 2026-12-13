import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lotes } from '../../src/db/schema';
import { getUltimasNovedades } from '../../src/modules/novedades/service';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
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

async function setup() {
  const owner = await createUser(app);
  const campo = await createCampo(app, owner);
  const lector = await createUser(app);
  const lector2 = await createUser(app);
  const outsider = await createUser(app);
  await addMember(app, campo, lector, 'lector');
  await addMember(app, campo, lector2, 'lector');
  return { owner, campo, lector, lector2, outsider };
}

async function call(
  user: { id: string } | null,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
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

const foto = (campoId: string, kind = 'novedad_foto') =>
  `campos/${campoId}/${kind}/${randomUUID()}.jpg`;
const nov = (over: Record<string, unknown> = {}) => ({
  fecha: '2026-12-01',
  texto: 'Llovió bien',
  ...over,
});

describe('POST /campos/:id/novedades', () => {
  it('401 sin sesión, 403 sin acceso', async () => {
    const { campo, outsider } = await setup();
    expect((await call(null, 'POST', `/campos/${campo.id}/novedades`, nov())).statusCode).toBe(401);
    expect((await call(outsider, 'POST', `/campos/${campo.id}/novedades`, nov())).statusCode).toBe(
      403,
    );
  });

  it('el lector puede crear; con fotos firmadas y lote', async () => {
    const { campo, lector } = await setup();
    const [lote] = await app.db.insert(lotes).values({ campoId: campo.id, name: 'L1' }).returning();
    const key = foto(campo.id);
    const res = await call(lector, 'POST', `/campos/${campo.id}/novedades`, {
      ...nov(),
      loteId: lote!.id,
      fotoKeys: [key],
    });
    expect(res.statusCode).toBe(201);
    const b = res.json();
    expect(b.authorId).toBe(lector.id);
    expect(b.loteId).toBe(lote!.id);
    expect(b.fotos).toHaveLength(1);
    expect(b.fotos[0].key).toBe(key);
    expect(b.fotos[0].url).toContain('sig=');
  });

  it('valida fotos: máx 6, campo ajeno, kind distinto', async () => {
    const { campo, owner } = await setup();
    const url = `/campos/${campo.id}/novedades`;
    const seven = Array.from({ length: 7 }, () => foto(campo.id));
    expect((await call(owner, 'POST', url, nov({ fotoKeys: seven }))).statusCode).toBe(400);
    const six = Array.from({ length: 6 }, () => foto(campo.id));
    expect((await call(owner, 'POST', url, nov({ fotoKeys: six }))).statusCode).toBe(201);
    const ajena = foto(randomUUID());
    expect((await call(owner, 'POST', url, nov({ fotoKeys: [ajena] }))).json().error.code).toBe(
      'invalid_key',
    );
    const pdf = foto(campo.id, 'analisis_pdf');
    expect((await call(owner, 'POST', url, nov({ fotoKeys: [pdf] }))).json().error.code).toBe(
      'invalid_key',
    );
  });

  it('lote de otro campo → 400; texto vacío y fecha inválida → 400', async () => {
    const { campo, owner } = await setup();
    const otro = await createCampo(app, owner);
    const [lote] = await app.db.insert(lotes).values({ campoId: otro.id, name: 'X' }).returning();
    const url = `/campos/${campo.id}/novedades`;
    const r = await call(owner, 'POST', url, nov({ loteId: lote!.id }));
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe('invalid_lote');
    expect((await call(owner, 'POST', url, nov({ texto: ' ' }))).statusCode).toBe(400);
    expect((await call(owner, 'POST', url, nov({ fecha: '2026-02-30' }))).statusCode).toBe(400);
  });
});

describe('PATCH/DELETE /novedades/:id', () => {
  async function created(user: { id: string }, campoId: string, over = {}) {
    const r = await call(user, 'POST', `/campos/${campoId}/novedades`, nov(over));
    return r.json() as { id: string };
  }

  it('el autor edita y borra su novedad', async () => {
    const { campo, lector } = await setup();
    const n = await created(lector, campo.id);
    const p = await call(lector, 'PATCH', `/novedades/${n.id}`, { texto: 'Editado' });
    expect(p.statusCode).toBe(200);
    expect(p.json().texto).toBe('Editado');
    expect((await call(lector, 'DELETE', `/novedades/${n.id}`)).statusCode).toBe(204);
    expect((await call(lector, 'DELETE', `/novedades/${n.id}`)).statusCode).toBe(404);
  });

  it('el responsable edita y borra la de otro', async () => {
    const { campo, lector, owner } = await setup();
    const n = await created(lector, campo.id);
    expect((await call(owner, 'PATCH', `/novedades/${n.id}`, { texto: 'Mod' })).statusCode).toBe(
      200,
    );
    expect((await call(owner, 'DELETE', `/novedades/${n.id}`)).statusCode).toBe(204);
  });

  it('otro lector no puede (403) ni un ajeno al campo', async () => {
    const { campo, lector, lector2, outsider } = await setup();
    const n = await created(lector, campo.id);
    for (const u of [lector2, outsider]) {
      expect((await call(u, 'PATCH', `/novedades/${n.id}`, { texto: 'x' })).statusCode).toBe(403);
      expect((await call(u, 'DELETE', `/novedades/${n.id}`)).statusCode).toBe(403);
    }
  });

  it('un autor con acceso vencido o removido ya no edita', async () => {
    const { campo, owner } = await setup();
    const ex = await createUser(app);
    await addMember(app, campo, ex, 'lector', new Date(Date.now() + 60_000));
    const n = await created(ex, campo.id);
    await app.db.execute(
      (await import('drizzle-orm'))
        .sql`UPDATE campo_members SET expires_at = now() - interval '1 day' WHERE user_id = ${ex.id}`,
    );
    expect((await call(ex, 'PATCH', `/novedades/${n.id}`, { texto: 'x' })).statusCode).toBe(403);
    expect((await call(owner, 'PATCH', `/novedades/${n.id}`, { texto: 'x' })).statusCode).toBe(200);
  });

  it('valida fotos/lote al editar y permite desvincular el lote', async () => {
    const { campo, owner } = await setup();
    const [lote] = await app.db.insert(lotes).values({ campoId: campo.id, name: 'L' }).returning();
    const n = await created(owner, campo.id, { loteId: lote!.id });
    const bad = await call(owner, 'PATCH', `/novedades/${n.id}`, {
      fotoKeys: [foto(randomUUID())],
    });
    expect(bad.statusCode).toBe(400);
    const ok = await call(owner, 'PATCH', `/novedades/${n.id}`, {
      loteId: null,
      fotoKeys: [foto(campo.id)],
    });
    expect(ok.json().loteId).toBeNull();
    expect(ok.json().fotos).toHaveLength(1);
    expect((await call(owner, 'PATCH', `/novedades/${n.id}`, {})).statusCode).toBe(400);
  });

  it('404 si la novedad no existe', async () => {
    const { owner } = await setup();
    expect(
      (await call(owner, 'PATCH', `/novedades/${randomUUID()}`, { texto: 'x' })).statusCode,
    ).toBe(404);
  });
});

describe('GET /campos/:id/novedades', () => {
  it('403 sin acceso; el lector lista', async () => {
    const { campo, lector, outsider } = await setup();
    expect((await call(outsider, 'GET', `/campos/${campo.id}/novedades`)).statusCode).toBe(403);
    const r = await call(lector, 'GET', `/campos/${campo.id}/novedades`);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ novedades: [], nextCursor: null });
  });

  it('pagina por cursor: fecha desc con id como desempate, sin repetir ni perder', async () => {
    const { campo, owner } = await setup();
    const fechas = ['2026-12-03', '2026-12-03', '2026-12-03', '2026-12-02', '2026-12-01'];
    const ids: string[] = [];
    for (const [i, fecha] of fechas.entries()) {
      const r = await call(
        owner,
        'POST',
        `/campos/${campo.id}/novedades`,
        nov({ fecha, texto: `n${i}` }),
      );
      ids.push(r.json().id);
    }
    const seen: { id: string; fecha: string }[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const q = `limit=2${cursor ? `&cursor=${cursor}` : ''}`;
      const r = await call(owner, 'GET', `/campos/${campo.id}/novedades?${q}`);
      expect(r.statusCode).toBe(200);
      const b = r.json();
      seen.push(...b.novedades);
      cursor = b.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen.map((s) => s.id).sort()).toEqual([...ids].sort());
    for (let i = 1; i < seen.length; i++) {
      const a = seen[i - 1]!;
      const b = seen[i]!;
      expect(a.fecha > b.fecha || (a.fecha === b.fecha && a.id > b.id)).toBe(true);
    }
  });

  it('cursor inválido → 400; limit fuera de rango → 400', async () => {
    const { campo, owner } = await setup();
    const r = await call(owner, 'GET', `/campos/${campo.id}/novedades?cursor=basura`);
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe('invalid_cursor');
    expect((await call(owner, 'GET', `/campos/${campo.id}/novedades?limit=500`)).statusCode).toBe(
      400,
    );
  });

  it('no mezcla novedades de otros campos', async () => {
    const { campo, owner } = await setup();
    const otro = await createCampo(app, owner);
    await call(owner, 'POST', `/campos/${otro.id}/novedades`, nov());
    const r = await call(owner, 'GET', `/campos/${campo.id}/novedades`);
    expect(r.json().novedades).toHaveLength(0);
  });
});

describe('getUltimasNovedades', () => {
  it('devuelve las últimas n serializadas con URLs firmadas', async () => {
    const { campo, owner } = await setup();
    for (const fecha of ['2026-12-01', '2026-12-02', '2026-12-03']) {
      await call(
        owner,
        'POST',
        `/campos/${campo.id}/novedades`,
        nov({ fecha, fotoKeys: [foto(campo.id)] }),
      );
    }
    const r = await getUltimasNovedades(app.db, app.storage, campo.id, 2);
    expect(r.map((n) => n.fecha)).toEqual(['2026-12-03', '2026-12-02']);
    expect(r[0]!.fotos[0]!.url).toContain('sig=');
  });
});
