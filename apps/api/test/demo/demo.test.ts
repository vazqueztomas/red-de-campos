import { DEMO_EMAIL_DOMAIN } from '@campos/shared/demo';
import { like } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../../src/config';
import { loadConfig } from '../../src/config';
import { usageEvents, users } from '../../src/db/schema';
import { createCampo, createUser, ensureGeo, inject, loginAs, TEST_PASSWORD } from '../factories';
import { buildTestApp, createTestClock, jobsOf, readOutbox, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
const TOMAS = 'tomas@example.com';
const DEMO_CONFIG: Partial<Config> = { DEMO_MODE: 'on', DEMO_ALLOWED_EMAILS: [TOMAS] };

type App = Awaited<ReturnType<typeof buildTestApp>>;
let app: App;

/** Cookie jar mínimo: aplica los Set-Cookie de una respuesta sobre las cookies actuales. */
function applyCookies(jar: string, res: LightMyRequestResponse): string {
  const map = new Map(
    jar
      .split(';')
      .map((c) => c.trim())
      .filter(Boolean)
      .map((c) => {
        const i = c.indexOf('=');
        return [c.slice(0, i), c.slice(i + 1)] as [string, string];
      }),
  );
  for (const c of res.cookies) {
    const expired = c.expires && new Date(c.expires).getTime() <= clock.now().getTime();
    if (!c.value || expired) map.delete(c.name);
    else map.set(c.name, c.value);
  }
  return [...map].map(([k, v]) => `${k}=${v}`).join('; ');
}

const me = async (cookie: string) =>
  (await inject(app, { method: 'GET', url: '/v1/me', cookie })).json().user;

async function enter(cookie: string, persona: 'responsable' | 'muestreador') {
  const res = await inject(app, {
    method: 'POST',
    url: '/v1/demo/enter',
    payload: { persona },
    cookie,
  });
  return { res, cookie: applyCookies(cookie, res) };
}

describe('modo demo (habilitado para una cuenta)', () => {
  beforeAll(async () => {
    app = await buildTestApp({ clock, config: DEMO_CONFIG });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb(app.db);
    await ensureGeo(app);
  });

  it('la cuenta habilitada entra como responsable, cambia a muestreador y vuelve a su cuenta', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    let jar = await loginAs(app, tomas);

    const st = await inject(app, { method: 'GET', url: '/v1/demo', cookie: jar });
    expect(st.statusCode).toBe(200);
    expect(st.json()).toMatchObject({ active: null, originEmail: TOMAS });

    const r1 = await enter(jar, 'responsable');
    expect(r1.res.statusCode).toBe(200);
    expect(r1.res.json().active).toBe('responsable');
    expect(r1.res.json().campos).toHaveLength(3);
    jar = r1.cookie;
    expect((await me(jar)).email).toBe(`responsable@${DEMO_EMAIL_DOMAIN}`);

    const r2 = await enter(jar, 'muestreador');
    expect(r2.res.statusCode).toBe(200);
    jar = r2.cookie;
    expect((await me(jar)).email).toBe(`muestreador@${DEMO_EMAIL_DOMAIN}`);

    // El muestreador demo ve la ficha completa del campo donde es lector y la pública del cerrado.
    const lista = r2.res.json().campos as Array<{ id: string; name: string }>;
    const grande = lista.find((c) => c.name === 'La Demo Grande')!;
    const cerrado = lista.find((c) => c.name.startsWith('Campo Cerrado'))!;
    const ensayo = lista.find((c) => c.name.startsWith('El Ensayo'))!;
    const fg = await inject(app, { method: 'GET', url: `/v1/campos/${grande.id}`, cookie: jar });
    expect(fg.json().access).toBe('lector');
    const fe = await inject(app, { method: 'GET', url: `/v1/campos/${ensayo.id}`, cookie: jar });
    expect(fe.json().access).toBe('pending');
    const fc = await inject(app, { method: 'GET', url: `/v1/campos/${cerrado.id}`, cookie: jar });
    expect(fc.json().access).toBe('none');
    // y puede pedir acceso al cerrado
    const req = await inject(app, {
      method: 'POST',
      url: `/v1/campos/${cerrado.id}/access-requests`,
      payload: { message: 'hola' },
      cookie: jar,
    });
    expect(req.statusCode).toBe(201);

    const out = await inject(app, { method: 'POST', url: '/v1/demo/exit', cookie: jar });
    expect(out.statusCode).toBe(204);
    jar = applyCookies(jar, out);
    expect((await me(jar)).email).toBe(TOMAS);
    expect(jar).not.toContain('sid_demo_origin');

    // auditoría: cada entrada y la salida quedan registradas a nombre de la cuenta real.
    // `track` no se espera (fire-and-forget): se espera a que el INSERT de la salida termine.
    const demoEvents = () =>
      app.db
        .select({ type: usageEvents.type, userId: usageEvents.userId })
        .from(usageEvents)
        .where(like(usageEvents.type, 'demo_%'));
    await vi.waitFor(async () => expect(await demoEvents()).toHaveLength(3));
    const events = await demoEvents();
    expect(events.map((e) => e.type).sort()).toEqual([
      'demo_entrar_muestreador',
      'demo_entrar_responsable',
      'demo_salir',
    ]);
    expect(new Set(events.map((e) => e.userId))).toEqual(new Set([tomas.id]));
  });

  it('reiniciar vuelve los datos demo al estado inicial', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const { cookie, res } = await enter(await loginAs(app, tomas), 'responsable');
    const id = res.json().campos[0].id as string;
    await inject(app, { method: 'DELETE', url: `/v1/campos/${id}`, cookie });
    const reset = await inject(app, { method: 'POST', url: '/v1/demo/reset', cookie });
    expect(reset.statusCode).toBe(200);
    expect(reset.json().campos).toHaveLength(3);
    expect(reset.json().active).toBe('responsable');
  });

  it('un usuario común no puede usar el modo demo (404 en todo)', async () => {
    const otro = await createUser(app);
    const c = await loginAs(app, otro);
    expect((await inject(app, { method: 'GET', url: '/v1/demo', cookie: c })).statusCode).toBe(404);
    const { res } = await enter(c, 'responsable');
    expect(res.statusCode).toBe(404);
    for (const url of ['/v1/demo/exit', '/v1/demo/reset']) {
      expect((await inject(app, { method: 'POST', url, cookie: c })).statusCode).toBe(404);
    }
    // y no se creó nada
    const demo = await app.db
      .select()
      .from(users)
      .where(like(users.email, `%@${DEMO_EMAIL_DOMAIN}`));
    expect(demo).toHaveLength(0);
  });

  it('sin sesión: 404', async () => {
    const res = await inject(app, { method: 'GET', url: '/v1/demo' });
    expect(res.statusCode).toBe(404);
  });

  it('sin clave configurada, la cuenta habilitada sin email verificado no puede entrar', async () => {
    const tomas = await createUser(app, { email: TOMAS, verified: false });
    const { res } = await enter(await loginAs(app, tomas), 'responsable');
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('demo_locked');
  });

  it('una sesión demo sin la cookie de origen (o con una falsa) no puede cambiar de persona', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const { cookie } = await enter(await loginAs(app, tomas), 'responsable');
    const sid = cookie.split('; ').find((c) => c.startsWith('sid='))!;
    expect((await enter(sid, 'muestreador')).res.statusCode).toBe(404);
    const forged = `${sid}; sid_demo_origin=${'x'.repeat(43)}`;
    expect((await enter(forged, 'muestreador')).res.statusCode).toBe(404);
    // con la sesión real de OTRO usuario como origen tampoco
    const otro = await createUser(app);
    const otroSid = (await loginAs(app, otro)).slice('sid='.length);
    expect((await enter(`${sid}; sid_demo_origin=${otroSid}`, 'muestreador')).res.statusCode).toBe(
      404,
    );
  });

  it('las cuentas demo no aceptan login con contraseña ni registro con su dominio', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    await enter(await loginAs(app, tomas), 'responsable');
    const login = await inject(app, {
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: `responsable@${DEMO_EMAIL_DOMAIN}`, password: TEST_PASSWORD },
    });
    expect(login.statusCode).toBe(401);
    const reg = await inject(app, {
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `otro@${DEMO_EMAIL_DOMAIN}`,
        password: TEST_PASSWORD,
        nombre: 'X',
        actividad: 'otro',
        acceptTerms: true,
      },
    });
    expect(reg.statusCode).toBe(400);
    expect(reg.json().error.code).toBe('email_reserved');
  });

  it('logout en modo demo cierra también la sesión real', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const real = await loginAs(app, tomas);
    const { cookie } = await enter(real, 'responsable');
    const out = await inject(app, { method: 'POST', url: '/v1/auth/logout', cookie });
    expect(out.statusCode).toBe(204);
    expect((await inject(app, { method: 'GET', url: '/v1/me', cookie: real })).statusCode).toBe(
      401,
    );
  });

  describe('aislamiento entre campos demo y reales', () => {
    it('un usuario real no ve campos demo en la búsqueda ni por id, ni puede pedirles acceso', async () => {
      const tomas = await createUser(app, { email: TOMAS });
      const { res } = await enter(await loginAs(app, tomas), 'responsable');
      const demoIds = (res.json().campos as Array<{ id: string }>).map((c) => c.id);

      const real = await createUser(app);
      const c = await loginAs(app, real);
      const s = await inject(app, {
        method: 'GET',
        url: '/v1/search/campos',
        query: { q: 'demo' },
        cookie: c,
      });
      expect(s.json().items).toEqual([]);
      for (const id of demoIds) {
        expect(
          (await inject(app, { method: 'GET', url: `/v1/campos/${id}`, cookie: c })).statusCode,
        ).toBe(404);
        const r = await inject(app, {
          method: 'POST',
          url: `/v1/campos/${id}/access-requests`,
          payload: {},
          cookie: c,
        });
        expect(r.statusCode).toBe(404);
      }
    });

    it('un usuario demo no ve campos reales ni puede invitar a cuentas reales', async () => {
      const owner = await createUser(app);
      const real = await createCampo(app, owner, { name: 'Campo Real Demo' });
      const tomas = await createUser(app, { email: TOMAS });
      const { cookie, res } = await enter(await loginAs(app, tomas), 'responsable');

      const s = await inject(app, {
        method: 'GET',
        url: '/v1/search/campos',
        query: { q: 'demo' },
        cookie,
      });
      const names = (s.json().items as Array<{ name: string }>).map((i) => i.name);
      expect(names).not.toContain('Campo Real Demo');
      expect(names.length).toBeGreaterThan(0);
      expect(
        (await inject(app, { method: 'GET', url: `/v1/campos/${real.id}`, cookie })).statusCode,
      ).toBe(404);

      const demoId = res.json().campos[0].id as string;
      const inv = await inject(app, {
        method: 'POST',
        url: `/v1/campos/${demoId}/invitations`,
        payload: { email: owner.email, role: 'lector' },
        cookie,
      });
      expect(inv.statusCode).toBe(400);
      expect(inv.json().error.code).toBe('demo_sandbox');
    });

    it('lo que hacen las cuentas demo no entra en las métricas ni manda emails', async () => {
      const tomas = await createUser(app, { email: TOMAS });
      const { cookie, res } = await enter(await loginAs(app, tomas), 'muestreador');
      const cerrado = (res.json().campos as Array<{ id: string; name: string }>).find((c) =>
        c.name.startsWith('Campo Cerrado'),
      )!;
      await inject(app, { method: 'GET', url: '/v1/search/campos', query: { q: 'x' }, cookie });
      await inject(app, {
        method: 'POST',
        url: `/v1/campos/${cerrado.id}/access-requests`,
        payload: {},
        cookie,
      });
      await new Promise((r) => setTimeout(r, 50));
      const ev = await app.db.select({ type: usageEvents.type }).from(usageEvents);
      expect(ev.map((e) => e.type)).toEqual(['demo_entrar_muestreador']);

      // el email a la responsable demo se descarta al procesar la cola
      const jobs = jobsOf(app);
      expect(jobs.enqueued('send_email').length).toBeGreaterThan(0);
      await jobs.runPending();
      expect(readOutbox(app)).toEqual([]);
    });
  });
});

describe('modo demo con clave (sin emails verificados)', () => {
  const KEY = 'clave-secreta-de-prueba-123';
  beforeAll(async () => {
    app = await buildTestApp({
      clock,
      config: {
        ...DEMO_CONFIG,
        DEMO_ALLOWED_EMAILS: [TOMAS, 'otra@example.com'],
        DEMO_ACCESS_KEY: KEY,
      },
    });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb(app.db);
    await ensureGeo(app);
  });

  const unlock = (cookie: string | undefined, key: string) =>
    inject(app, { method: 'POST', url: '/v1/demo/unlock', payload: { key }, cookie });

  it('la cuenta de la lista sin verificar entra después de ingresar la clave una vez', async () => {
    const tomas = await createUser(app, { email: TOMAS, verified: false });
    let jar = await loginAs(app, tomas);
    const st = await inject(app, { method: 'GET', url: '/v1/demo', cookie: jar });
    expect(st.statusCode).toBe(403);
    expect(st.json().error.code).toBe('demo_locked');
    expect((await enter(jar, 'responsable')).res.statusCode).toBe(403);

    const bad = await unlock(jar, 'otra-clave-cualquiera');
    expect(bad.statusCode).toBe(403);
    expect(bad.json().error.code).toBe('invalid_key');

    const ok = await unlock(jar, KEY);
    expect(ok.statusCode).toBe(200);
    jar = applyCookies(jar, ok);
    expect(jar).toContain('demo_unlock=');
    const r = await enter(jar, 'muestreador');
    expect(r.res.statusCode).toBe(200);
    jar = r.cookie;
    expect((await me(jar)).email).toBe(`muestreador@${DEMO_EMAIL_DOMAIN}`);
    const out = await inject(app, { method: 'POST', url: '/v1/demo/exit', cookie: jar });
    expect(out.statusCode).toBe(204);
    expect((await me(applyCookies(jar, out))).email).toBe(TOMAS);
  });

  it('el email verificado ya no alcanza: con clave configurada hace falta la clave', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const { res } = await enter(await loginAs(app, tomas), 'responsable');
    expect(res.statusCode).toBe(403);
  });

  it('un usuario fuera de la lista no puede desbloquear ni con la clave correcta', async () => {
    const otro = await createUser(app);
    const c = await loginAs(app, otro);
    const res = await unlock(c, KEY);
    expect(res.statusCode).toBe(404);
    expect(res.cookies.find((k) => k.name === 'demo_unlock')).toBeUndefined();
    expect((await unlock(undefined, KEY)).statusCode).toBe(404);
  });

  it('la cookie de desbloqueo de una cuenta no sirve para otra', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const otra = await createUser(app, { email: 'otra@example.com' });
    const ok = await unlock(await loginAs(app, tomas), KEY);
    const cookie = ok.cookies.find((k) => k.name === 'demo_unlock')!;
    const jar = `${await loginAs(app, otra)}; demo_unlock=${cookie.value}`;
    expect((await enter(jar, 'responsable')).res.statusCode).toBe(403);
    expect(
      (await enter(`${await loginAs(app, otra)}; demo_unlock=falsa`, 'responsable')).res.statusCode,
    ).toBe(403);
  });

  it('limita los intentos de clave', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const c = await loginAs(app, tomas);
    for (let i = 0; i < 5; i++) expect((await unlock(c, 'mala-mala-mala')).statusCode).toBe(403);
    expect((await unlock(c, KEY)).statusCode).toBe(429);
  });
});

describe('modo demo apagado', () => {
  beforeAll(async () => {
    // Flag apagado (default) aunque el email esté en la lista.
    app = await buildTestApp({ clock, config: { DEMO_ALLOWED_EMAILS: [TOMAS] } });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb(app.db);
    await ensureGeo(app);
  });

  it('ni la cuenta de la lista puede usarlo', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const c = await loginAs(app, tomas);
    expect((await inject(app, { method: 'GET', url: '/v1/demo', cookie: c })).statusCode).toBe(404);
    expect((await enter(c, 'responsable')).res.statusCode).toBe(404);
  });
});

describe('config del modo demo', () => {
  const base = { DATABASE_URL: 'postgres://x@localhost/db' };
  it('por defecto está apagado y sin emails', () => {
    const c = loadConfig(base);
    expect(c.DEMO_MODE).toBe('off');
    expect(c.DEMO_ALLOWED_EMAILS).toEqual([]);
  });
  it('normaliza la lista de emails', () => {
    const c = loadConfig({ ...base, DEMO_MODE: 'on', DEMO_ALLOWED_EMAILS: ' A@B.com , c@d.com' });
    expect(c.DEMO_ALLOWED_EMAILS).toEqual(['a@b.com', 'c@d.com']);
  });
});
