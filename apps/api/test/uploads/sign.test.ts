import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, resetDb } from '../helpers';

let app: Awaited<ReturnType<typeof buildTestApp>>;
const KEY_RE =
  /^campos\/[0-9a-f-]{36}\/(campo_foto|novedad_foto|analisis_pdf)\/[0-9a-f-]{36}\.\w+$/;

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
  const editor = await createUser(app);
  const lector = await createUser(app);
  const outsider = await createUser(app);
  await addMember(app, campo, editor, 'editor');
  await addMember(app, campo, lector, 'lector');
  return { owner, campo, editor, lector, outsider };
}

async function sign(user: { id: string } | null, payload: Record<string, unknown>) {
  return inject(app, {
    method: 'POST',
    url: '/v1/uploads/sign',
    payload,
    ...(user ? { cookie: await loginAs(app, user) } : {}),
  });
}

const base = (campoId: string, over: Record<string, unknown> = {}) => ({
  campoId,
  kind: 'campo_foto',
  contentType: 'image/jpeg',
  sizeBytes: 1000,
  ...over,
});

describe('POST /v1/uploads/sign', () => {
  it('401 sin sesión', async () => {
    const { campo } = await setup();
    expect((await sign(null, base(campo.id))).statusCode).toBe(401);
  });

  it('campo_foto requiere campo.edit (solo responsable)', async () => {
    const { campo, owner, editor } = await setup();
    const ok = await sign(owner, base(campo.id));
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.key).toMatch(KEY_RE);
    expect(body.key).toContain(`campos/${campo.id}/campo_foto/`);
    expect(body.key.endsWith('.jpg')).toBe(true);
    expect(body.method).toBe('PUT');
    expect(body.headers['Content-Type']).toBe('image/jpeg');
    expect((await sign(editor, base(campo.id))).statusCode).toBe(403);
  });

  it('novedad_foto lo puede pedir un lector; un ajeno no', async () => {
    const { campo, lector, outsider } = await setup();
    const p = base(campo.id, { kind: 'novedad_foto', contentType: 'image/webp' });
    const r = await sign(lector, p);
    expect(r.statusCode).toBe(200);
    expect(r.json().key.endsWith('.webp')).toBe(true);
    expect((await sign(outsider, p)).statusCode).toBe(403);
  });

  it('analisis_pdf requiere write_data: editor sí, lector no', async () => {
    const { campo, editor, lector } = await setup();
    const p = base(campo.id, { kind: 'analisis_pdf', contentType: 'application/pdf' });
    const r = await sign(editor, p);
    expect(r.statusCode).toBe(200);
    expect(r.json().key.endsWith('.pdf')).toBe(true);
    expect((await sign(lector, p)).statusCode).toBe(403);
  });

  it('campo inexistente da 404 y kind inválido 400', async () => {
    const { campo, owner } = await setup();
    const r = await sign(owner, base('00000000-0000-4000-8000-000000000000'));
    expect(r.statusCode).toBe(404);
    expect((await sign(owner, base(campo.id, { kind: 'otro' }))).statusCode).toBe(400);
  });

  it('rechaza tipos que no corresponden al kind', async () => {
    const { campo, owner } = await setup();
    const a = await sign(owner, base(campo.id, { contentType: 'application/pdf' }));
    expect(a.statusCode).toBe(400);
    expect(a.json().error.code).toBe('invalid_content_type');
    const b = await sign(owner, base(campo.id, { kind: 'analisis_pdf', contentType: 'image/png' }));
    expect(b.statusCode).toBe(400);
    const c = await sign(owner, base(campo.id, { contentType: 'image/gif' }));
    expect(c.statusCode).toBe(400);
  });

  it('límites de tamaño: imágenes 10 MB, pdf 20 MB', async () => {
    const { campo, owner } = await setup();
    const MB = 1024 * 1024;
    expect((await sign(owner, base(campo.id, { sizeBytes: 10 * MB }))).statusCode).toBe(200);
    const big = await sign(owner, base(campo.id, { sizeBytes: 10 * MB + 1 }));
    expect(big.statusCode).toBe(413);
    expect(big.json().error.code).toBe('file_too_large');
    const pdf = { kind: 'analisis_pdf', contentType: 'application/pdf' };
    expect((await sign(owner, base(campo.id, { ...pdf, sizeBytes: 20 * MB }))).statusCode).toBe(
      200,
    );
    expect((await sign(owner, base(campo.id, { ...pdf, sizeBytes: 20 * MB + 1 }))).statusCode).toBe(
      413,
    );
    expect((await sign(owner, base(campo.id, { sizeBytes: 0 }))).statusCode).toBe(400);
  });
});

describe('PUT /v1/uploads/local/*', () => {
  async function signed(over: Record<string, unknown> = {}) {
    const { campo, owner } = await setup();
    const r = await sign(owner, base(campo.id, over));
    const url = new URL(r.json().uploadUrl);
    return { url, key: r.json().key as string, path: url.pathname + url.search };
  }
  const put = (path: string, body: Buffer, ct = 'image/jpeg') =>
    inject(app, { method: 'PUT', url: path, payload: body, headers: { 'content-type': ct } });

  it('guarda el archivo con la URL firmada (sin header CSRF) y se puede leer con GET firmado', async () => {
    const { key, path } = await signed({ sizeBytes: 5 });
    const r = await put(path, Buffer.from('hello'));
    expect(r.statusCode).toBe(200);
    const stored = app.storage as unknown as { pathFor(k: string): string };
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(stored.pathFor(key), 'utf8')).toBe('hello');
    const getUrl = new URL(await app.storage.getSignedUrl(key, { method: 'GET' }));
    const g = await inject(app, { method: 'GET', url: getUrl.pathname + getUrl.search });
    expect(g.statusCode).toBe(200);
    expect(g.body).toBe('hello');
  });

  it('responde el preflight CORS del navegador solo para orígenes permitidos', async () => {
    const { path } = await signed({ sizeBytes: 5 });
    const origin = app.config.ALLOWED_ORIGINS[0]!;
    const pre = await app.inject({
      method: 'OPTIONS',
      url: path,
      headers: {
        origin,
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(pre.statusCode).toBe(204);
    expect(pre.headers['access-control-allow-origin']).toBe(origin);
    expect(pre.headers['access-control-allow-methods']).toContain('PUT');
    expect(String(pre.headers['access-control-allow-headers']).toLowerCase()).toContain(
      'content-type',
    );
    const r = await inject(app, {
      method: 'PUT',
      url: path,
      payload: Buffer.from('hello'),
      headers: { 'content-type': 'image/jpeg', origin },
    });
    expect(r.statusCode).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe(origin);

    const ajeno = await app.inject({
      method: 'OPTIONS',
      url: path,
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'PUT' },
    });
    expect(ajeno.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rechaza un cuerpo mayor al tamaño declarado', async () => {
    const { key, path } = await signed({ sizeBytes: 5 });
    const r = await put(path, Buffer.from('hello world'));
    expect(r.statusCode).toBe(413);
    const stored = app.storage as unknown as { pathFor(k: string): string };
    const { existsSync } = await import('node:fs');
    expect(existsSync(stored.pathFor(key))).toBe(false);
  });

  it('rechaza un cuerpo menor al declarado', async () => {
    const { path } = await signed({ sizeBytes: 50 });
    expect((await put(path, Buffer.from('hello'))).statusCode).toBe(400);
  });

  it('rechaza firma alterada, tamaño alterado, Content-Type distinto y URL vencida', async () => {
    const { url, path } = await signed({ sizeBytes: 5 });
    const tampered = new URL(url);
    tampered.searchParams.set('sig', 'a'.repeat(64));
    expect((await put(tampered.pathname + tampered.search, Buffer.from('hello'))).statusCode).toBe(
      403,
    );
    const bigger = new URL(url);
    bigger.searchParams.set('size', '500');
    expect((await put(bigger.pathname + bigger.search, Buffer.from('hello'))).statusCode).toBe(403);
    expect((await put(path, Buffer.from('hello'), 'image/png')).statusCode).toBe(400);

    const expired = new URL(url);
    expired.searchParams.set('exp', String(Math.floor(Date.now() / 1000) - 10));
    expect((await put(expired.pathname + expired.search, Buffer.from('hello'))).statusCode).toBe(
      403,
    );
  });

  it('la firma de otro método (GET) no sirve para PUT', async () => {
    const { key } = await signed({ sizeBytes: 5 });
    const g = new URL(await app.storage.getSignedUrl(key, { method: 'GET' }));
    g.searchParams.set('size', '5');
    g.searchParams.set('ct', 'image/jpeg');
    expect((await put(g.pathname + g.search, Buffer.from('hello'))).statusCode).toBe(403);
  });

  it('no existe en producción', async () => {
    const prod = await buildTestApp({});
    await prod.close();
    const { buildApp } = await import('../../src/app');
    const p = await buildApp({
      config: { ...app.config, NODE_ENV: 'production' },
      db: app.db,
      clock: app.clock,
      mailer: app.mailer,
      storage: app.storage,
      jobs: app.jobs,
    });
    const r = await p.inject({
      method: 'PUT',
      url: `/v1/uploads/local/campos/${'a'.repeat(8)}-aaaa-aaaa-aaaa-aaaaaaaaaaaa/campo_foto/x.jpg?exp=1&sig=x`,
      payload: 'x',
    });
    expect(r.statusCode).toBe(404);
    await p.close();
  });
});
