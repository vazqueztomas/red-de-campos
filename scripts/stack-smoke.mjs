#!/usr/bin/env node
// pnpm stack:smoke — prueba de humo del stack local (sin dependencias; Node >= 22).
// Verifica: health (API y web con su rewrite), registro, email en Mailpit, verificación, creación de campo,
// búsqueda, y subida firmada a MinIO. Sale con código 1 en el primer fallo.

const API = (process.env.SMOKE_API_URL ?? 'http://localhost:3001').replace(/\/$/, '');
const WEB = (process.env.SMOKE_WEB_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const MAILPIT = (process.env.SMOKE_MAILPIT_URL ?? 'http://localhost:8025').replace(/\/$/, '');

const run = Date.now().toString(36);
const EMAIL = `smoke-${run}@campos.test`;
const PASSWORD = 'smoke-test-2026';

/** Extrae el token de verificación del cuerpo de un email (`.../verificar-email?token=...`). */
export function extractVerifyToken(text) {
  const m = /verificar-email\?token=([A-Za-z0-9_%.\-~]+)/.exec(text ?? '');
  return m ? decodeURIComponent(m[1]) : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let step = 0;
const ok = (msg) => console.log(`  ok  ${++step}. ${msg}`);

function fail(msg, extra) {
  console.error(`\nFALLO en el paso ${step + 1}: ${msg}`);
  if (extra !== undefined)
    console.error(typeof extra === 'string' ? extra : JSON.stringify(extra, null, 2));
  process.exit(1);
}

async function http(url, init = {}) {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(15_000), ...init });
  } catch (e) {
    return fail(
      `no se pudo conectar a ${url} (${e.cause?.code ?? e.message}). ¿Está corriendo pnpm stack:up?`,
    );
  }
}

async function json(res, what, expected = [200]) {
  const body = await res.json().catch(() => null);
  if (!expected.includes(res.status)) {
    if (res.status === 429)
      console.error('(rate limit de registro: 5 por hora por IP; esperá o corré pnpm stack:reset)');
    fail(`${what} respondió ${res.status}`, body);
  }
  return body;
}

async function main() {
  console.log(`Smoke del stack  api=${API}  web=${WEB}  mailpit=${MAILPIT}\n`);

  // 1-2. health
  const health = await json(await http(`${API}/v1/health`), 'GET /v1/health');
  if (!health?.ok || !health?.db) fail('health no reporta db ok', health);
  ok('API /v1/health (con db)');

  const webHome = await http(`${WEB}/`);
  if (webHome.status >= 500) fail(`la web respondió ${webHome.status} en /`);
  const viaRewrite = await json(
    await http(`${WEB}/api/health`),
    'GET web /api/health (rewrite a la API)',
  );
  if (!viaRewrite?.ok) fail('el rewrite /api/* de la web no llega a la API', viaRewrite);
  ok('web sirve / y el rewrite /api/* llega a la API');

  // 3. registro
  const reg = await http(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'campos' },
    body: JSON.stringify({
      email: EMAIL,
      password: PASSWORD,
      nombre: 'Smoke Test',
      actividad: 'productor',
      acceptTerms: true,
    }),
  });
  await json(reg, 'POST /v1/auth/register', [201]);
  const cookie = reg.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  if (!cookie) fail('el registro no devolvió cookie de sesión');
  ok(`registro de ${EMAIL}`);

  // 4. el email llega a Mailpit (lo envía la cola de jobs por SMTP, justo después de responder)
  let message = null;
  for (let i = 0; i < 40 && !message; i++) {
    const list = await json(
      await http(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${EMAIL}`)}`),
      'Mailpit /api/v1/search',
    );
    const first = list?.messages?.[0];
    if (first)
      message = await json(
        await http(`${MAILPIT}/api/v1/message/${first.ID}`),
        'Mailpit /api/v1/message',
      );
    else await sleep(1000);
  }
  if (!message)
    fail(`el email de verificación no llegó a Mailpit en 40 s (¿worker de jobs / SMTP?)`);
  const token = extractVerifyToken(message.Text) ?? extractVerifyToken(message.HTML);
  if (!token) fail('el email llegó pero no tiene el link de verificación', message.Text);
  ok('email de verificación recibido en Mailpit');

  // 5. verificar
  const authed = { 'content-type': 'application/json', 'x-requested-with': 'campos', cookie };
  await json(
    await http(`${API}/v1/auth/verify-email`, {
      method: 'POST',
      headers: authed,
      body: JSON.stringify({ token }),
    }),
    'POST /v1/auth/verify-email',
  );
  ok('email verificado con el token del mail');

  // 6. crear campo (necesita áreas sembradas: el arranque de la API las siembra)
  const provs = await json(
    await http(`${API}/v1/admin-areas?country=AR&level=1`),
    'GET /v1/admin-areas',
  );
  const area1 = provs?.items?.find((a) => a.name === 'Buenos Aires') ?? provs?.items?.[0];
  if (!area1) fail('no hay provincias sembradas (admin_areas vacío)', provs);
  const name = `Campo Smoke ${run}`;
  const campo = await json(
    await http(`${API}/v1/campos`, {
      method: 'POST',
      headers: authed,
      body: JSON.stringify({
        name,
        countryCode: 'AR',
        area1Id: area1.id,
        localidad: 'Pergamino',
        location: { lat: -33.89, lng: -60.57 },
        superficieHa: 120,
      }),
    }),
    'POST /v1/campos',
    [201],
  );
  ok(`campo creado (${campo.id})`);

  // 7. búsqueda
  const found = await json(
    await http(`${API}/v1/search/campos?q=${encodeURIComponent(name)}`, { headers: { cookie } }),
    'GET /v1/search/campos',
  );
  if (!found?.items?.some((c) => c.id === campo.id))
    fail('la búsqueda no devolvió el campo recién creado', found);
  ok('búsqueda encuentra el campo');

  // 8. subida firmada a MinIO
  const bytes = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==', 'base64'); // JPEG mínimo (contenido irrelevante)
  const signed = await json(
    await http(`${API}/v1/uploads/sign`, {
      method: 'POST',
      headers: authed,
      body: JSON.stringify({
        campoId: campo.id,
        kind: 'campo_foto',
        contentType: 'image/jpeg',
        sizeBytes: bytes.length,
      }),
    }),
    'POST /v1/uploads/sign',
  );
  const put = await http(signed.uploadUrl, { method: 'PUT', headers: signed.headers, body: bytes });
  if (!put.ok) fail(`el PUT firmado respondió ${put.status}`, await put.text().catch(() => ''));
  ok(`subida firmada (PUT ${new URL(signed.uploadUrl).host}) aceptada (${put.status})`);

  console.log(`\nSmoke OK (${step} verificaciones).`);
}

// Solo corre como script (no al importar extractVerifyToken desde un test).
import { fileURLToPath } from 'node:url';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
