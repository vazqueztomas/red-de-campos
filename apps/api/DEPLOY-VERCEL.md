# Deploy de la API en Vercel

La API corre como **una sola Vercel Function de Node** (Fluid compute) en un proyecto de Vercel
aparte del de la web. Base: Neon Postgres con PostGIS. Plan Hobby.

## Cómo está armado

- `api/index.mjs`: la función. Solo reexporta `dist/vercel/index.mjs`.
- `src/vercel.ts`: el entry real. En el cold start carga la config, crea el pool (`max: 3`,
  `attachDatabasePool`), `createDeps(config, db, { defer: waitUntil })`, `buildApp`,
  `registerWorkers`, `registerExpiryCron` y `app.ready()`. Cada pedido se pasa con
  `app.server.emit('request', req, res)` (el patrón del ejemplo oficial de Fastify en Vercel).
  Pone `TRUST_PROXY=true` (Vercel pisa `X-Forwarded-For` con la IP real del cliente; sin eso el
  rate limit por IP sería uno solo para todos).
- `scripts/build-vercel.mjs`: empaqueta `src/vercel.ts` con esbuild en un archivo. Hace falta porque
  Node nativo no resuelve los imports sin extensión ni los `.ts` de `@campos/shared`, y porque
  `@fastify/autoload` recorre `src/modules` en tiempo de ejecución (Vercel no lo ve al trazar la
  función). En el bundle, autoload se reemplaza por un módulo generado que importa cada `routes.ts`
  (mismo filtro que `app.ts`): sumar un módulo sigue sin tocar nada. Los paquetes de `node_modules`
  quedan externos y Vercel los traza (incluye el binario de argon2).
- `vercel.json`: `framework: null` (si no, Vercel detecta Fastify y usa `src/server.ts`), rewrite
  de todo a `/api`, `maxDuration` 60 s y el cron diario.
- `public/robots.txt`: tiene que existir. Sin una carpeta `public`, Vercel sirve como estáticos
  todos los archivos que no están en `api/` (el código fuente).

### Build

Vercel (`@vercel/node`) corre el script `vercel-build` de `apps/api/package.json` justo antes de
trazar la función:

```
pnpm build:vercel   # bundle → dist/vercel/index.mjs
pnpm db:deploy      # migraciones + seed de países/áreas (src/db/prestart.ts)
```

No se usa `buildCommand` en `vercel.json` a propósito: con un Build Command, Vercel agrega otro
builder (el de estáticos) que puede correr en otro orden o en paralelo con el de la función. El
**Build Command del proyecto tiene que quedar vacío** (sin override).

### Migraciones en el deploy

`pnpm db:deploy` (`src/db/prestart.ts`, el mismo que usa el contenedor al arrancar):

- Usa `DATABASE_URL_UNPOOLED` (conexión directa de Neon) si está; si no, `DATABASE_URL`.
- **Producción** (`VERCEL_ENV=production`): migra siempre. Si falla, falla el build y no se
  publica la versión.
- **Preview**: solo con `MIGRATE_PREVIEW=1`, que se define únicamente si las previews tienen su
  propia base (p. ej. una rama de Neon por preview). Si no, se saltea con un log.
- Sin `DATABASE_URL`: se saltea con un log claro.

Las migraciones corren antes de que la versión nueva quede activa: la versión anterior sirve un
rato con el esquema nuevo. Las migraciones tienen que ser compatibles hacia atrás (agregar, no
renombrar ni borrar en el mismo deploy).

## Configuración del proyecto en Vercel (dashboard)

- **Root Directory:** `apps/api`.
- **Include files outside the root directory in the Build Step:** activado (hace falta
  `packages/shared` y el `pnpm-lock.yaml` de la raíz).
- **Framework Preset:** Other (igual lo fija `vercel.json`).
- **Build Command / Output Directory:** sin override. **Install Command:** lo define `vercel.json`
  (`pnpm install --frozen-lockfile --prod=false --filter api...`).
- **Node.js Version:** 24.x (igual que el Dockerfile y `.nvmrc`).
- **Fluid compute:** activado (default en proyectos nuevos; `waitUntil` y la concurrencia lo usan).
- **Región de funciones:** la misma que la base de Neon (p. ej. `gru1` São Paulo con Neon
  `aws-sa-east-1`, o `iad1` con `aws-us-east-1`). Cada consulta cruza esa distancia.
- **Dominio:** p. ej. `api.<dominio>`; es el que usa la web en `API_URL`.

### Variables de entorno (Production; Preview si corresponde)

| Variable                                    | Valor                                                                                                                                                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                  | `production` (en producción exige `STORAGE_DRIVER=blob` y rechaza `MAIL_DRIVER=console`)                                                                                                              |
| `DATABASE_URL`                              | URL **pooled** de Neon (host `...-pooler...`, `sslmode=require`)                                                                                                                                      |
| `DATABASE_URL_UNPOOLED`                     | URL **directa** de Neon, solo para migraciones                                                                                                                                                        |
| `WEB_ORIGIN`                                | `https://<dominio de la web>` (links de los emails, CSRF)                                                                                                                                             |
| `ALLOWED_ORIGINS`                           | `https://<dominio de la web>` (separar con comas si hay más)                                                                                                                                          |
| `API_ORIGIN`                                | `https://<dominio de la API>`                                                                                                                                                                         |
| `MAIL_DRIVER`                               | `off` en el MVP (no manda emails; ver "MVP sin email"). Más adelante `resend`                                                                                                                         |
| `RESEND_API_KEY`                            | solo con `MAIL_DRIVER=resend`: la clave de Resend                                                                                                                                                     |
| `MAIL_FROM`                                 | solo con `MAIL_DRIVER=resend`: p. ej. `Tranquera <avisos@<dominio>>` (dominio verificado)                                                                                                             |
| `STORAGE_DRIVER`                            | `blob`                                                                                                                                                                                                |
| `BLOB_STORE_ID` (o `BLOB_READ_WRITE_TOKEN`) | los crea Vercel al conectar el store de Blob al proyecto (ver abajo); no cargarlos a mano                                                                                                             |
| `CRON_SECRET`                               | secreto aleatorio de 16+ caracteres; Vercel Cron lo manda como `Authorization: Bearer ...`                                                                                                            |
| `ARCGIS_ROUTING_API_KEY`                    | opcional. Clave de ArcGIS SOLO de servidor con privilegios Routing y Origin-Destination Cost Matrix (planificador de recorridos). Sin ella las distancias son estimadas                               |
| `FORECAST_PROVIDER`                         | `metno` (default, MET Norway, CC BY 4.0) o `off`                                                                                                                                                      |
| `NDVI_PROVIDER`                             | `earthsearch` (default, Sentinel-2 L2A vía Earth Search, sin clave) u `off`                                                                                                                           |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`    | claves de los avisos push (`pnpm --filter api push:keys`). Sin ellas los avisos quedan apagados (`GET /v1/push` → `configured: false`). `VAPID_SUBJECT` (opcional): `mailto:` o URL https de contacto |
| `DEMO_MODE`                                 | opcional: `on` habilita el modo demo (`docs/modo-demo.md`); default `off`                                                                                                                             |
| `DEMO_ALLOWED_EMAILS`                       | con `DEMO_MODE=on`: emails (separados por coma) que pueden usarlo; vacío = nadie                                                                                                                      |
| `DEMO_ACCESS_KEY`                           | con `DEMO_MODE=on`: clave (16+ caracteres, Sensitive) que se ingresa una vez en `/demo`                                                                                                               |
| `TERMS_VERSION`                             | opcional (default `2026-12`)                                                                                                                                                                          |
| `MIGRATE_PREVIEW`                           | solo en Preview y solo si las previews tienen base propia: `1`                                                                                                                                        |

Con la integración de Neon para Vercel, `DATABASE_URL` y `DATABASE_URL_UNPOOLED` se crean solas.

## Archivos: Vercel Blob

Fotos de campos y novedades y PDFs de análisis de suelo van a un store de **Vercel Blob privado**
(`STORAGE_DRIVER=blob`, `src/modules/storage/blob.ts`). Nada es legible sin una URL firmada.

- **Store:** Storage → Create → Blob, acceso **Private**, región la misma de la función (`gru1`) o
  la más cercana que ofrezca. Conectarlo al proyecto `red-de-campos-api` (Production y Preview).
  La conexión puede ser OIDC (crea `BLOB_STORE_ID`; la función recibe `VERCEL_OIDC_TOKEN` sola) o
  con token fijo (`BLOB_READ_WRITE_TOKEN`). La config exige uno de los dos. **Si hay
  `BLOB_READ_WRITE_TOKEN`, el driver lo pasa explícito y gana sobre OIDC** (sin eso, el SDK prueba
  OIDC primero cuando existe `BLOB_STORE_ID`). Hoy el store (`store_re0pMyot8zvaQ7oT`, privado, gru1) está conectado con token. No hace falta CORS ni nada en la web.
- **Subida:** `POST /v1/uploads/sign` chequea permisos (`authorize`), tipo y tamaño, y devuelve
  una URL **prefirmada** de Blob (`presignUrl` con un token de `issueSignedToken`) más los headers
  del `PUT`. El navegador sube directo a Blob: los bytes no pasan por la función, así que no
  aplica el límite de 4,5 MB del cuerpo. La URL fija el pathname (`campos/<campoId>/<kind>/<uuid>.<ext>`),
  el Content-Type declarado, un tamaño máximo igual al declarado, no pisa archivos y vence a los
  10 minutos. (A diferencia de R2, Blob no exige el tamaño exacto: solo el máximo.)
- **Lectura:** URLs `GET` prefirmadas que vencen (10 minutos), igual que antes. Se firman sin red
  (HMAC); solo pedir el token de delegación llama a la API de Blob, y se cachea 2 horas por
  instancia.
- **Borrado:** `del()` del SDK desde la API.
- **Hobby:** Blob está en todos los planes; el free tier tiene cupo de almacenamiento,
  operaciones y transferencia mensual (ver _Usage_ del store). Las lecturas por URL firmada pasan
  por el CDN de Blob.
- **Local:** Blob no tiene emulador. `pnpm dev` y los tests usan el driver `local` (disco); el
  stack de Docker usa el driver S3 (`r2`) contra MinIO, que en producción solo se acepta con
  `R2_ENDPOINT` definido.

## Neon

- Extensiones: la migración `0000_extensions.sql` crea `postgis`, `pg_trgm`, `pgcrypto` y
  `unaccent`. Neon soporta las cuatro (PG16: PostGIS 3.3; PG17: PostGIS 3.5). El rol dueño de la
  base de Neon puede crearlas; no hace falta hacerlo a mano.
- Las migraciones van por la conexión directa (`DATABASE_URL_UNPOOLED`); la app, por el pooler
  (PgBouncer en modo transacción): nada de estado de sesión (`SET`, `LISTEN`, advisory locks de
  sesión) en el código de la app.

## Web

El proyecto de la web tiene que tener `API_URL=https://<dominio de la API>` (sin `/v1` ni barra
final) **en el build**: el rewrite `/api/:path* → ${API_URL}/v1/:path*` de `next.config.ts` se
resuelve al compilar. Si cambia el dominio de la API hay que redeployar la web. El navegador habla
siempre con el dominio de la web, así que la cookie de sesión es de ese dominio y no hace falta CORS
en la API.

## MVP sin email (`MAIL_DRIVER=off`)

Decisión de Tomas (2026-12-13): el MVP sale sin emails (sin Resend ni dominio todavía). Con
`MAIL_DRIVER=off` la API no manda nada (cada email que se habría mandado deja una línea de log sin
destinatario ni datos) y `GET /v1/config` responde `{ "emailEnabled": false }` para que la web
oculte lo que depende del email:

- **Registro:** no se manda verificación y no se exige para crear campos. El banner de
  "verificá tu email" no aparece.
- **Solicitudes de acceso:** el responsable las ve en Notificaciones y las aprueba o rechaza en
  la pantalla de accesos del campo (`POST /v1/access-requests/:id/decision`). El link de decisión
  por email no existe sin email.
- **Invitaciones a alguien sin cuenta:** la respuesta trae `inviteUrl` y la web lo muestra para
  copiar y compartir a mano. Ese link (token secreto) alcanza para aceptar sin email verificado;
  la cuenta tiene que tener el mismo email invitado. Las invitaciones no se reclaman solas al
  registrarse (eso sigue pidiendo email verificado).
- **Recuperar contraseña y reenviar verificación:** `503 email_disabled`; la web oculta el link.
- El driver de Resend sigue en el código: para activarlo, `MAIL_DRIVER=resend`, `RESEND_API_KEY`
  y `MAIL_FROM`.

## Cron y emails en Hobby

Hobby permite crons de a lo sumo una vez por día y con precisión de una hora
(`0 11 * * *` = entre 11:00 y 11:59 UTC, 8-9 h en Argentina). Por eso:

- Los emails se mandan **apenas termina la respuesta**, con `waitUntil` (la función sigue viva
  hasta que terminan, dentro de `maxDuration`).
- Lo que quedó pendiente (un envío que falló y espera reintento) y los avisos de vencimiento los
  procesa el cron diario `GET /v1/cron/daily`. Un reintento puede tardar hasta un día.
- Vercel solo dispara crons en la versión de producción.

## Probar el bundle sin Vercel

Con la base local migrada y sembrada:

```
pnpm --filter api build:vercel
DATABASE_URL=postgres://campos:campos@localhost:5432/campos pnpm --filter api smoke:vercel
```

Monta `dist/vercel/index.mjs` en un servidor HTTP de Node y prueba `/v1/health`, el login del seed,
`/v1/me` con la cookie y un 404.
