import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { rateLimits } from '../../src/db/schema';
import { createRateLimiter } from '../../src/modules/auth/rate-limit';
import { inject } from '../factories';
import { buildTestApp, createTestClock, resetDb } from '../helpers';

const clock = createTestClock('2026-12-13T12:00:00Z');
let appA: Awaited<ReturnType<typeof buildTestApp>>;
let appB: Awaited<ReturnType<typeof buildTestApp>>;

beforeAll(async () => {
  // Dos instancias de la API sobre la misma base (como dos funciones de Vercel).
  appA = await buildTestApp({ clock });
  appB = await buildTestApp({ clock });
});
afterAll(async () => {
  await appA.close();
  await appB.close();
});
beforeEach(async () => {
  await resetDb(appA.db);
  clock.set('2026-12-13T12:00:00Z');
});

const login = (app: typeof appA, remoteAddress: string) =>
  inject(app, {
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'x@test.com', password: 'mal' },
    remoteAddress,
  });

describe('rate limit en la DB', () => {
  it('el límite de login se comparte entre dos instancias de la app', async () => {
    const ip = '10.7.0.1';
    for (let i = 0; i < 5; i++) {
      expect((await login(appA, ip)).statusCode).toBe(401);
      expect((await login(appB, ip)).statusCode).toBe(401);
    }
    const a = await login(appA, ip);
    const b = await login(appB, ip);
    expect(a.statusCode).toBe(429);
    expect(b.statusCode).toBe(429);
    expect(b.json().error.code).toBe('rate_limited');
    // otra IP no se ve afectada
    expect((await login(appB, '10.7.0.2')).statusCode).toBe(401);
    // pasada la ventana, se libera en las dos
    clock.advance(60_001);
    expect((await login(appB, ip)).statusCode).toBe(401);
    expect((await login(appA, ip)).statusCode).toBe(401);
  });

  it('createRateLimiter: ventana fija con el reloj inyectado y claves con prefijo', async () => {
    // `hit` limpia filas vencidas con probabilidad 1%: sin fijar el azar, a veces borra
    // 'otro:k' (vencida tras avanzar el reloj) y falla el chequeo final.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const opts = { name: 'prueba', max: 2, windowMs: 1000 };
    const l1 = createRateLimiter(appA, opts);
    const l2 = createRateLimiter(appB, opts);
    await l1.hit('k');
    await l2.hit('k');
    await expect(l1.hit('k')).rejects.toMatchObject({ code: 'rate_limited', status: 429 });
    // otro limiter con la misma clave tiene su propio cupo
    await createRateLimiter(appA, { ...opts, name: 'otro' }).hit('k');
    clock.advance(999);
    await expect(l2.hit('k')).rejects.toMatchObject({ code: 'rate_limited' });
    clock.advance(1);
    await l2.hit('k');
    await l1.hit('k');
    await expect(l1.hit('k')).rejects.toMatchObject({ code: 'rate_limited' });
    const rows = await appA.db.select().from(rateLimits);
    const row = rows.find((r) => r.key === 'prueba:k')!;
    expect(row.count).toBe(3);
    expect(row.resetAt.toISOString()).toBe('2026-12-13T12:00:02.000Z');
    expect(rows.map((r) => r.key).sort()).toEqual(['otro:k', 'prueba:k']);
    random.mockRestore();
  });
});
