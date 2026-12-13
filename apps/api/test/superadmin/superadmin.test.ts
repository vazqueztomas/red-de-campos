import { eq } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../../src/config';
import { adminAudit, appErrors, campos, lluvias, users } from '../../src/db/schema';
import { addMember, createCampo, createUser, ensureGeo, inject, loginAs } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

// Reloj en la hora real: las filas toman `created_at` de la base y las cookies vencen en tiempo real.
const clock = createTestClock(new Date().toISOString());
const TOMAS = 'tomas@example.com';
const KEY = 'clave-super-admin-de-prueba';
const SA_CONFIG: Partial<Config> = {
  SUPERADMIN_MODE: 'on',
  SUPERADMIN_EMAILS: [TOMAS],
  SUPERADMIN_ACCESS_KEY: KEY,
};

type App = Awaited<ReturnType<typeof buildTestApp>>;
let app: App;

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
    const expired = c.expires && new Date(c.expires).getTime() <= Date.now();
    if (!c.value || expired) map.delete(c.name);
    else map.set(c.name, c.value);
  }
  return [...map].map(([k, v]) => `${k}=${v}`).join('; ');
}

const get = (url: string, cookie?: string) => inject(app, { method: 'GET', url, cookie });
const post = (url: string, cookie: string, payload?: Record<string, unknown>) =>
  inject(app, { method: 'POST', url, cookie, payload });

/** Tomas logueado y con la clave ingresada. */
async function superAdmin() {
  const tomas = await createUser(app, { email: TOMAS, nombre: 'Tomas' });
  const jar = await loginAs(app, tomas);
  const res = await post('/v1/superadmin/unlock', jar, { key: KEY });
  expect(res.statusCode).toBe(200);
  return { tomas, jar: applyCookies(jar, res) };
}

const SA_ROUTES: Array<[string, string]> = [
  ['GET', '/v1/superadmin/session'],
  ['GET', '/v1/superadmin/stats'],
  ['GET', '/v1/superadmin/users'],
  ['GET', '/v1/superadmin/campos'],
  ['GET', '/v1/superadmin/reportes'],
  ['GET', '/v1/superadmin/audit'],
  ['GET', '/v1/superadmin/flags'],
  ['GET', '/v1/superadmin/health'],
  ['GET', '/v1/superadmin/export/usuarios'],
  ['POST', '/v1/superadmin/demo/reset'],
];

describe('modo super admin', () => {
  beforeAll(async () => {
    app = await buildTestApp({ clock, config: SA_CONFIG });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDb(app.db);
    await ensureGeo(app);
  });

  it('un usuario normal, el responsable de un campo y un admin de moderación reciben 404', async () => {
    const normal = await createUser(app);
    const responsable = await createUser(app);
    await createCampo(app, responsable);
    const moderador = await createUser(app, { isAdmin: true });
    const otro = await createUser(app);
    const campo = await createCampo(app, otro);
    await addMember(app, campo, normal, 'editor');
    for (const u of [normal, responsable, moderador]) {
      const jar = await loginAs(app, u);
      for (const [method, url] of SA_ROUTES) {
        const res = await inject(app, { method: method as 'GET', url, cookie: jar });
        expect(res.statusCode, `${method} ${url}`).toBe(404);
      }
      // Ni con la clave correcta.
      expect((await post('/v1/superadmin/unlock', jar, { key: KEY })).statusCode).toBe(404);
    }
    // Sin sesión, también 404.
    expect((await get('/v1/superadmin/stats')).statusCode).toBe(404);
  });

  it('la cuenta de la lista sin la clave recibe 403 superadmin_locked; con clave mala, auditado', async () => {
    const tomas = await createUser(app, { email: TOMAS });
    const jar = await loginAs(app, tomas);
    const res = await get('/v1/superadmin/stats', jar);
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('superadmin_locked');
    const bad = await post('/v1/superadmin/unlock', jar, { key: 'otra-clave-cualquiera' });
    expect(bad.statusCode).toBe(403);
    const rows = await app.db.select().from(adminAudit);
    expect(rows.map((r) => r.action)).toEqual(['clave_incorrecta']);
  });

  it('con el modo apagado no existe, aunque esté en la lista', async () => {
    const off = await buildTestApp({ clock, config: { ...SA_CONFIG, SUPERADMIN_MODE: 'off' } });
    try {
      const tomas = await createUser(off, { email: TOMAS });
      const jar = await loginAs(off, tomas);
      const res = await inject(off, { method: 'GET', url: '/v1/superadmin/session', cookie: jar });
      expect(res.statusCode).toBe(404);
    } finally {
      await off.close();
    }
  });

  it('estadísticas: registros, campos, lluvias y embudo, sin contar cuentas demo', async () => {
    const { jar } = await superAdmin();
    const resp = await createUser(app);
    const campo = await createCampo(app, resp);
    await app.db
      .insert(lluvias)
      .values({ campoId: campo.id, fecha: '2026-12-12', mm: 12, createdBy: resp.id });
    await createUser(app, { email: 'responsable@demo.tranquera.invalid' });
    await inject(app, { method: 'POST', url: '/v1/usage/visita' });
    await app.track(null, null, 'visita');

    const desde = new Date(Date.now() - 20 * 86_400_000).toISOString();
    const hasta = new Date(Date.now() + 86_400_000).toISOString();
    const range = `desde=${desde}&hasta=${hasta}`;
    const res = await get(`/v1/superadmin/stats?periodo=dia&${range}`, jar);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.serie.length).toBeGreaterThanOrEqual(21);
    const sum = (k: string) =>
      body.serie.reduce((a: number, p: Record<string, number>) => a + p[k]!, 0);
    expect(sum('registros')).toBe(2); // Tomas + responsable (la demo no cuenta)
    expect(sum('campos')).toBe(1);
    expect(sum('lluvias')).toBe(1);
    expect(body.enRango.registros).toBe(2);
    expect(body.totales.usuarios).toBe(2);
    expect(body.embudo).toEqual({ visitas: 2, registros: 2, conCampo: 1, conLluvia: 1 });

    for (const periodo of ['semana', 'mes']) {
      const r = await get(`/v1/superadmin/stats?periodo=${periodo}&${range}`, jar);
      expect(r.statusCode).toBe(200);
      expect(r.json().enRango.registros).toBe(2);
    }
  });

  it('usuarios: teléfono enmascarado, revelar queda auditado', async () => {
    const { jar } = await superAdmin();
    const u = await createUser(app, { nombre: 'Laura Pérez' });
    await app.db.update(users).set({ telefono: '+54 9 2477 123456' }).where(eq(users.id, u.id));

    const list = await get('/v1/superadmin/users?q=laura perez', jar);
    expect(list.statusCode).toBe(200);
    expect(list.json().items).toHaveLength(1);
    expect(list.json().items[0].telefono).toBe('•••• 3456');
    expect(JSON.stringify(list.json())).not.toContain('password');

    const detail = await get(`/v1/superadmin/users/${u.id}`, jar);
    expect(detail.json().telefono).toBe('•••• 3456');
    const reveal = await post(`/v1/superadmin/users/${u.id}/reveal-phone`, jar);
    expect(reveal.json().telefono).toBe('+54 9 2477 123456');
    const actions = (await app.db.select().from(adminAudit)).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['ver_usuario', 'revelar_telefono']));
    // El dato revelado no queda en la auditoría.
    expect(JSON.stringify(await app.db.select().from(adminAudit))).not.toContain('123456');
  });

  it('suspender cierra sus sesiones e impide entrar; reactivar lo devuelve', async () => {
    const { jar, tomas } = await superAdmin();
    const u = await createUser(app);
    const userJar = await loginAs(app, u);
    const sus = await post(`/v1/superadmin/users/${u.id}/suspend`, jar, { motivo: 'spam' });
    expect(sus.statusCode).toBe(200);
    expect((await get('/v1/me', userJar)).statusCode).toBe(401);
    const login = await inject(app, {
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: u.email, password: u.password },
    });
    expect(login.statusCode).toBe(403);
    expect(login.json().error.code).toBe('account_suspended');
    // A sí mismo no.
    expect(
      (await post(`/v1/superadmin/users/${tomas.id}/suspend`, jar, { motivo: 'x y z' })).statusCode,
    ).toBe(400);
    await post(`/v1/superadmin/users/${u.id}/unsuspend`, jar);
    const again = await inject(app, {
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: u.email, password: u.password },
    });
    expect(again.statusCode).toBe(200);
  });

  it('ocultar un campo lo saca de la ficha pública y el responsable no puede mostrarlo', async () => {
    const { jar } = await superAdmin();
    const resp = await createUser(app);
    const campo = await createCampo(app, resp);
    const respJar = await loginAs(app, resp);
    const visitante = await loginAs(app, await createUser(app));
    expect((await get(`/v1/campos/${campo.id}`, visitante)).statusCode).toBe(200);

    expect(
      (await post(`/v1/superadmin/campos/${campo.id}/hide`, jar, { motivo: 'falso' })).statusCode,
    ).toBe(200);
    expect((await get(`/v1/campos/${campo.id}`, visitante)).statusCode).toBe(404);
    const patch = await inject(app, {
      method: 'PATCH',
      url: `/v1/campos/${campo.id}`,
      cookie: respJar,
      payload: { hidden: false },
    });
    expect(patch.statusCode).toBe(403);
    expect(patch.json().error.code).toBe('hidden_by_moderation');

    await post(`/v1/superadmin/campos/${campo.id}/unhide`, jar);
    const [row] = await app.db.select().from(campos).where(eq(campos.id, campo.id));
    expect(row!.hidden).toBe(false);
    expect(row!.moderatedHiddenAt).toBeNull();
  });

  it('"ver como" es de solo lectura, no cuenta en métricas y vuelve a la cuenta real', async () => {
    const { jar, tomas } = await superAdmin();
    const u = await createUser(app, { nombre: 'Martín' });
    const campo = await createCampo(app, u);
    const imp = await post(`/v1/superadmin/users/${u.id}/impersonate`, jar);
    expect(imp.statusCode).toBe(200);
    const asUser = applyCookies(jar, imp);

    const me = (await get('/v1/me', asUser)).json().user;
    expect(me.id).toBe(u.id);
    expect(me.readOnly).toBe(true);
    expect((await get('/v1/superadmin/impersonation', asUser)).json().viendoComo).toBe('Martín');
    expect((await get(`/v1/campos/${campo.id}/ficha`, asUser)).statusCode).toBe(200);

    // Escrituras bloqueadas, y el área de super admin no existe dentro de "ver como".
    const write = await inject(app, {
      method: 'PATCH',
      url: '/v1/me',
      cookie: asUser,
      payload: { nombre: 'Otro' },
    });
    expect(write.statusCode).toBe(403);
    expect(write.json().error.code).toBe('read_only');
    expect((await get('/v1/superadmin/stats', asUser)).statusCode).toBe(404);

    const exit = await post('/v1/superadmin/impersonate/exit', asUser);
    expect(exit.statusCode).toBe(204);
    const back = applyCookies(asUser, exit);
    expect((await get('/v1/me', back)).json().user.id).toBe(tomas.id);
    expect((await get('/v1/superadmin/session', back)).statusCode).toBe(200);

    const actions = (await app.db.select().from(adminAudit)).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['ver_como', 'ver_como_fin']));
    const events = await app.db.execute(
      `SELECT count(*)::int AS n FROM usage_events WHERE type = 'ficha_vista'` as never,
    );
    expect((events as unknown as { rows: Array<{ n: number }> }).rows[0]!.n).toBe(0);
  });

  it('flags: con el registro cerrado nadie se registra; el cambio queda auditado', async () => {
    const { jar } = await superAdmin();
    const put = await inject(app, {
      method: 'PUT',
      url: '/v1/superadmin/flags/registro_abierto',
      cookie: jar,
      payload: { enabled: false },
    });
    expect(put.statusCode).toBe(200);
    const reg = await inject(app, {
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: 'nuevo@test.com',
        password: 'una-clave-larga-123',
        nombre: 'Nuevo',
        actividad: 'otro',
        acceptTerms: true,
      },
    });
    expect(reg.statusCode).toBe(403);
    expect(reg.json().error.code).toBe('registration_closed');
    const actions = (await app.db.select().from(adminAudit)).map((r) => r.action);
    expect(actions).toContain('cambiar_flag');
  });

  it('salud del sistema, export CSV y auditoría', async () => {
    const { jar } = await superAdmin();
    await app.db.insert(appErrors).values({ method: 'GET', route: '/v1/x', status: 500 });
    const health = await get('/v1/superadmin/health', jar);
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ db: { ok: true }, storage: { driver: 'local' } });
    expect(health.json().errores.ultimas24h).toBe(1);
    expect(JSON.stringify(health.json())).not.toContain(KEY);

    for (const kind of ['usuarios', 'campos', 'registros', 'auditoria']) {
      const csv = await get(`/v1/superadmin/export/${kind}.csv`, jar);
      expect(csv.statusCode, kind).toBe(200);
      expect(csv.headers['content-type']).toContain('text/csv');
    }
    const usuarios = (await get('/v1/superadmin/export/usuarios', jar)).body;
    expect(usuarios).toContain(TOMAS);
    expect(usuarios).not.toMatch(/argon2|telefono/);

    const auditRes = await get('/v1/superadmin/audit', jar);
    expect(auditRes.json().items.map((r: { action: string }) => r.action)).toContain('exportar');
  });
});
