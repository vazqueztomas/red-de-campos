import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCampo, createUser, ensureGeo, GEO, inject, loginAs } from './factories';
import { buildTestApp, createTestClock, jobsOf, resetDb } from './helpers';

/**
 * Tarea 4.2: ningún endpoint accesible sin permiso expone la ubicación exacta ni datos privados.
 * Cada endpoint nuevo accesible sin acceso al campo se agrega a la lista de abajo.
 */
const REAL = { lat: -33.123457, lng: -60.654321 };
const FORBIDDEN_KEYS = [
  'location',
  'comoLlegar',
  'contactoNombre',
  'contactoTelefono',
  'superficieHa',
  'lotes',
];
const MIN_DISTANCE_M = 500;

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
  jobsOf(app).clear();
});

function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function walk(value: unknown, path: string, keys: string[], nums: number[]) {
  if (typeof value === 'number') nums.push(value);
  else if (Array.isArray(value)) {
    for (const [i, v] of value.entries()) walk(v, `${path}[${i}]`, keys, nums);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      keys.push(`${path}.${k}`);
      walk(v, `${path}.${k}`, keys, nums);
    }
  }
}

/** Devuelve las filtraciones encontradas en un cuerpo JSON (vacío = limpio). */
function leaks(body: unknown, raw: string): string[] {
  const keys: string[] = [];
  const nums: number[] = [];
  walk(body, '$', keys, nums);
  const found: string[] = [];
  for (const k of keys) {
    const last = k.split('.').at(-1)!;
    if (FORBIDDEN_KEYS.includes(last)) found.push(`clave prohibida ${k}`);
  }
  // Cualquier par de números (en cualquier orden) que caiga a menos de 500 m del punto real.
  for (let i = 0; i < nums.length; i++) {
    for (let j = 0; j < nums.length; j++) {
      if (i === j) continue;
      const d = haversineM(REAL, { lat: nums[i]!, lng: nums[j]! });
      if (d < MIN_DISTANCE_M) found.push(`par (${nums[i]}, ${nums[j]}) a ${Math.round(d)} m`);
    }
  }
  // Las coordenadas exactas tampoco pueden aparecer dentro de textos.
  for (const needle of ['-33.1234', '-60.6543']) {
    if (raw.includes(needle)) found.push(`texto contiene ${needle}`);
  }
  return found;
}

describe('privacidad: endpoints accesibles sin acceso al campo', () => {
  it('ninguna respuesta expone claves prohibidas ni coordenadas a menos de 500 m', async () => {
    const owner = await createUser(app, { nombre: 'Rosa Responsable' });
    const campo = await createCampo(app, owner, {
      name: 'La Reservada',
      location: REAL,
      superficieHa: 321,
      comoLlegar: 'Ruta 8 km 123, tranquera azul',
      contacto: { nombre: 'Capataz Secreto', telefono: '+5491155550000' },
      area1Id: GEO.buenosAires,
      area2Id: GEO.pergamino,
    } as never);
    const stranger = await createUser(app, { nombre: 'Sin Acceso' });
    const cookie = await loginAs(app, stranger);
    const ownerCookie = await loginAs(app, owner);

    const seen: Array<{ label: string; status: number; body: unknown; raw: string }> = [];
    const call = async (
      label: string,
      opts: Parameters<typeof inject>[1],
      expectedStatus: number,
    ) => {
      const res = await inject(app, opts);
      expect(res.statusCode, `${label}: ${res.body}`).toBe(expectedStatus);
      seen.push({ label, status: res.statusCode, body: res.json(), raw: res.body });
      return res;
    };

    // Búsqueda por texto y "cerca de mí" (el solicitante está pegado al punto real).
    const byText = await call(
      'search?q',
      { method: 'GET', url: '/v1/search/campos', query: { q: 'reservada' } as never, cookie },
      200,
    );
    expect(byText.json().items).toHaveLength(1); // el test no pasa "vacío"
    const nearMe = await call(
      'search?lat,lng',
      {
        method: 'GET',
        url: '/v1/search/campos',
        query: { lat: REAL.lat, lng: REAL.lng, radiusKm: 20 } as never,
        cookie,
      },
      200,
    );
    expect(nearMe.json().items).toHaveLength(1);

    // Ficha sin acceso, y de nuevo con solicitud pendiente.
    await call('GET /campos/:id', { method: 'GET', url: `/v1/campos/${campo.id}`, cookie }, 200);

    await call(
      'check-duplicates',
      {
        method: 'POST',
        url: '/v1/campos/check-duplicates',
        payload: { name: 'La Reservada', location: REAL },
        cookie,
      },
      200,
    );

    const created = await call(
      'POST access-requests',
      {
        method: 'POST',
        url: `/v1/campos/${campo.id}/access-requests`,
        payload: { message: 'Hola, soy agrónomo' },
        cookie,
      },
      201,
    );
    expect(created.json().campoId).toBe(campo.id);

    await call(
      'GET /campos/:id (pendiente)',
      { method: 'GET', url: `/v1/campos/${campo.id}`, cookie },
      200,
    );

    // Preview por token (sin sesión), con el token del email al responsable.
    const mail = jobsOf(app)
      .enqueued<{ template: string; data: { token: string } }>('send_email')
      .find((j) => j.data.template === 'access_requested');
    expect(mail).toBeDefined();
    await call(
      'preview-by-token',
      {
        method: 'POST',
        url: '/v1/access-requests/preview-by-token',
        payload: { token: mail!.data.data.token },
      },
      200,
    );

    // Notificaciones del solicitante: el responsable rechaza y le llega access_decided.
    const list = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}/access-requests`,
      cookie: ownerCookie,
    });
    const requestId = list.json().items[0]?.id;
    expect(requestId).toBeTruthy();
    const decided = await inject(app, {
      method: 'POST',
      url: `/v1/access-requests/${requestId}/decision`,
      payload: { decision: 'reject' },
      cookie: ownerCookie,
    });
    expect(decided.statusCode).toBe(200);
    const notifs = await call(
      'GET /notifications',
      { method: 'GET', url: '/v1/notifications', cookie },
      200,
    );
    expect(JSON.stringify(notifs.json())).toContain('access_decided');

    // Contacto con la visibilidad por defecto ('miembros'): sin acceso no se entrega.
    await call(
      'GET /campos/:id/contacto',
      { method: 'GET', url: `/v1/campos/${campo.id}/contacto`, cookie },
      403,
    );

    // Sin acceso: la ficha sigue siendo la pública.
    await call(
      'GET /campos/:id (rechazado)',
      { method: 'GET', url: `/v1/campos/${campo.id}`, cookie },
      200,
    );

    // Cron diario: sin el secreto de Vercel Cron no corre nada ni devuelve datos.
    await call(
      'GET /cron/daily (sin secreto)',
      { method: 'GET', url: '/v1/cron/daily', cookie },
      401,
    );

    // Control: el mismo recorrido de detección SÍ detecta la ficha completa del responsable.
    const full = await inject(app, {
      method: 'GET',
      url: `/v1/campos/${campo.id}`,
      cookie: ownerCookie,
    });
    expect(leaks(full.json(), full.body).length).toBeGreaterThan(0);

    const problems = seen.flatMap((s) => leaks(s.body, s.raw).map((l) => `${s.label}: ${l}`));
    expect(problems).toEqual([]);
  });
});
