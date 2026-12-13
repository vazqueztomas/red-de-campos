// Prueba el bundle de Vercel (dist/vercel/index.mjs) sin Vercel: lo monta en un servidor HTTP de
// Node y pega a /v1/health y al login del seed. Uso (con la base local migrada y sembrada):
//   pnpm build:vercel && DATABASE_URL=postgres://campos:campos@localhost:5432/campos pnpm smoke:vercel
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { default: handler } = await import(
  pathToFileURL(resolve(root, 'dist/vercel/index.mjs')).href
);

const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const server = createServer((req, res) => {
  handler(req, res).catch((err) => {
    console.error(err);
    res.statusCode = 500;
    res.end('init error');
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let failed = false;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
  if (!ok) failed = true;
};

try {
  const health = await fetch(`${base}/v1/health`);
  check('GET /v1/health', health.status === 200, `${health.status} ${await health.text()}`);

  const login = await fetch(`${base}/v1/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      'x-requested-with': 'campos',
      'x-forwarded-for': '203.0.113.7',
    },
    body: JSON.stringify({ email: 'responsable@campos.test', password: 'campos-dev-2026' }),
  });
  const cookie = login.headers.get('set-cookie') ?? '';
  check(
    'POST /v1/auth/login',
    login.status === 200 && cookie.length > 0,
    `${login.status} ${login.status === 200 ? '' : await login.text()}`,
  );

  const me = await fetch(`${base}/v1/me`, { headers: { cookie: cookie.split(';')[0] } });
  check('GET /v1/me con la cookie', me.status === 200, `${me.status}`);

  const missing = await fetch(`${base}/v1/no-existe`);
  check('ruta inexistente → 404', missing.status === 404, `${missing.status}`);
} finally {
  server.close();
}
// El pool queda abierto (como en Vercel); se sale explícitamente.
process.exit(failed ? 1 : 0);
