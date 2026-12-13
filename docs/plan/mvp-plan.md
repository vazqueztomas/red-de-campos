# Red de Campos MVP — Plan de implementación (v2, revisado)

> **v2 (2026-12-13):** revisado contra el documento de diseño. Los cambios están marcados con **[v2]** en cada tarea; el resumen está en "Cambios de la v2" al final, y la división para subagentes en paralelo está en "Ejecución en paralelo".

> **Para quien ejecuta:** implementá este plan tarea por tarea. Cada tarea es un ciclo TDD (test que falla → implementación mínima → test verde → commit). No saltees el paso "verificar que falla".

**Objetivo:** PWA donde el responsable de un campo carga datos (lluvias, lotes, cultivos, suelo, novedades) y los profesionales buscan el campo, piden acceso y consultan la información, también offline.

**Arquitectura:** monorepo pnpm con `apps/api` (Fastify + TS + Drizzle + PostgreSQL/PostGIS), `apps/web` (Next.js PWA) y `packages/shared` (esquemas Zod). Los permisos están centralizados en `authorize()`. Los jobs corren con pg-boss. Archivos y emails van detrás de interfaces propias.

**Stack:** **[v2]** Node 24 LTS (Node 22 sale de soporte en abril 2027), pnpm 10, TypeScript 5, Fastify 5, Drizzle ORM + drizzle-kit, PostgreSQL 16 + PostGIS 3.4 + pg_trgm, Zod, argon2, pg-boss, @aws-sdk/client-s3 (R2), Resend, **[v2]** Next.js 16 (App Router; Turbopack es el bundler por defecto), Serwist con su integración para Turbopack (service worker), Dexie (IndexedDB), MapLibre GL + Terra Draw, Vitest, Playwright, Biome (formateo y lint).

**Diseño de referencia:** [2026-12-13-red-de-campos-design.md](design.md)

**Commits:** Conventional Commits con scope, en inglés. Ejemplo: `feat(lluvias): add idempotent rain upsert`. Un commit por tarea.

---

## Fase 0 — Esqueleto del repo

### Tarea 0.1: Monorepo y tooling

**Archivos:**
- Crear: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `biome.json`, `.gitignore`, `.nvmrc`, `.env.example`
- Crear: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/web/` (create-next-app), `packages/shared/package.json`, `packages/shared/src/index.ts`

**Pasos:**
1. `git init`, `pnpm init`. `pnpm-workspace.yaml` con `apps/*` y `packages/*`.
2. Scripts raíz: `dev`, `build`, `test`, `lint` (`biome check .`), `format` (`biome format --write .`), `typecheck` (`pnpm -r typecheck`).
3. `pnpm create next-app apps/web --ts --app --no-eslint --tailwind --src-dir`.
3b. **[v2]** `packages/shared` es un paquete interno sin build: `"exports": { "./*": "./src/*.ts" }`, importado como `@campos/shared/lluvias`. Así cada dominio agrega su archivo sin tocar un `index.ts` común (evita conflictos entre subagentes). En la web, `transpilePackages: ['@campos/shared']`.
4. Verificar: `pnpm lint && pnpm typecheck` pasan sin errores.
5. Commit: `chore(repo): scaffold pnpm monorepo with api, web and shared`

### Tarea 0.2: Postgres + PostGIS local

**Archivos:**
- Crear: `docker-compose.yml` (servicio `db`: imagen `postgis/postgis:16-3.4`, puerto 5432, base de datos `campos` y `campos_test`)
- Crear: `docker/initdb/01-extensions.sql`

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

**Pasos:**
1. `docker compose up -d db`.
2. Verificar: `docker compose exec db psql -U campos -c "SELECT postgis_version();"` devuelve la versión.
3. Commit: `chore(db): add local postgis via docker compose`

### Tarea 0.3: CLAUDE.md con "Local run & QA"

**Archivos:** Crear `CLAUDE.md`

Contenido mínimo de la sección `## Local run & QA`:
- Arranque: `docker compose up -d db && pnpm db:migrate && pnpm db:seed && pnpm dev`
- Puertos: API `3001`, web `3000`, DB `5432`.
- Seed: `pnpm db:seed` crea 3 usuarios de prueba (responsable, muestreador y admin; credenciales en `apps/api/src/db/seed.ts`) y 5 campos en Buenos Aires con lluvias y análisis.
- Servicios sandbox: mailer en modo `console` (los emails se escriben en `apps/api/.mail-outbox/`); storage en modo `local` (`apps/api/.uploads/`).
- No ejecutar: envío real de emails (`MAIL_DRIVER=resend`), subidas a R2 real, comandos contra la `DATABASE_URL` de producción, `pnpm db:reset` fuera de local.

Commit: `docs(repo): add CLAUDE.md with local run and QA section`

### Tarea 0.4: CI

**Archivos:** Crear `.github/workflows/ci.yml`

Job con el servicio `postgis/postgis:16-3.4` que corre `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck` y `pnpm test`. **[v2]** Un segundo job `e2e` (Playwright) se agrega en la Tarea 8.1, cuando exista la web.

Commit: `ci(repo): run lint, typecheck and tests on push`

---

## Fase 1 — Base de la API

### Tarea 1.1: App Fastify + config + healthcheck

**Archivos:**
- Crear: `apps/api/src/config.ts` (lee el env con Zod; falla al arrancar si falta algo)
- Crear: `apps/api/src/app.ts` (`buildApp(deps)` → instancia de Fastify; sin `listen`, para poder testear)
- Crear: `apps/api/src/server.ts` (`listen` en `PORT`)
- Test: `apps/api/test/health.test.ts`

**Paso 1 — test que falla:**
```ts
import { describe, it, expect } from 'vitest';
import { buildTestApp } from './helpers';

describe('GET /v1/health', () => {
  it('responde ok y verifica la DB', async () => {
    const app = await buildTestApp();
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, db: true });
  });
});
```
**Paso 2:** `pnpm --filter api test health` → FALLA (`buildTestApp` no existe).
**Paso 3:** implementar `buildApp`, el plugin de DB (pool `pg` + Drizzle) y la ruta health (`SELECT 1`). `test/helpers.ts` con `buildTestApp()`, que usa `DATABASE_URL_TEST`.
**[v2]** Detalles que necesita la ejecución en paralelo:
- **Una base por worker de Vitest:** el `globalSetup` migra una vez `campos_template`, y cada worker hace `CREATE DATABASE campos_test_<VITEST_POOL_ID> TEMPLATE campos_template`. Las suites limpian con `TRUNCATE … CASCADE` en `beforeEach`. Sin esto, los tests chocan entre sí.
- **Rutas con `@fastify/autoload`** sobre `src/modules/*/routes.ts`: cada módulo nuevo se registra solo, sin editar `app.ts`.
- `buildApp(deps)` recibe `{ db, mailer, storage, jobs, clock }` para poder inyectar fakes y el reloj.
**Paso 4:** test verde.
**Paso 5:** commit `feat(api): bootstrap fastify app with db healthcheck`

### Tarea 1.2: Esquema Drizzle y migración inicial

**Archivos:**
- Crear: `apps/api/src/db/schema/*.ts` (uno por dominio: `identity.ts`, `geo.ts`, `campos.ts`, `lluvias.ts`, `agro.ts`, `social.ts`, `ops.ts`)
- Crear: `apps/api/src/db/types/geography.ts` (customType de Drizzle para `geography(Point|Polygon,4326)`, que serializa a GeoJSON con `ST_AsGeoJSON` y lee con `ST_GeomFromGeoJSON`)
- Crear: `apps/api/drizzle.config.ts`, script `db:generate` y `db:migrate`
- Test: `apps/api/test/schema.test.ts`

Las tablas y columnas son las de la sección 4 del diseño, **[v2]** más estas, que el plan usa y el diseño no tiene:
- `campos.deleted_at timestamptz` (el borrado es soft delete, Tarea 3.4).
- `invitations.token_expires_at` (el token vence a los 14 días; `expires_at_access` es la duración del acceso, no del token) e `invitations.invited_by`.
- `access_requests.requested_role` no hace falta: desde el email siempre se aprueba como `lector`.
- `notifications.dedupe_key text` con índice único parcial (para que el aviso de vencimiento salga una sola vez, Tarea 6.3).
- Extensión `unaccent` y una función `immutable_unaccent(text)` para que la búsqueda ignore tildes ("La Union" encuentra "La Unión"). El índice trigram va sobre `immutable_unaccent(name)`.

**[v2]** Esta tarea crea **todo** el esquema. Las tareas posteriores no generan migraciones; si alguna necesita una columna nueva, se frena y se avisa (dos migraciones generadas en paralelo con drizzle-kit chocan).

**[v2]** Geografía en Drizzle: `fromDriver` recibe EWKB en hex, no GeoJSON. Para leer, usar `sql\`ST_AsGeoJSON(col)::json\`` en los selects (helper `geoJson(col)`); el `customType` solo se usa para escribir.

Agregar a mano en la migración:
```sql
CREATE INDEX campos_location_public_gix ON campos USING GIST (location_public);
CREATE INDEX campos_location_gix        ON campos USING GIST (location);
CREATE INDEX campos_name_trgm           ON campos USING GIN (immutable_unaccent(name) gin_trgm_ops);  -- [v2]
CREATE UNIQUE INDEX lluvias_unq ON lluvias (campo_id, COALESCE(pluviometro_id, '00000000-0000-0000-0000-000000000000'::uuid), fecha);
CREATE UNIQUE INDEX lotes_one_default ON lotes (campo_id) WHERE is_default;
ALTER TABLE lluvias ADD CONSTRAINT lluvias_mm_range CHECK (mm >= 0 AND mm <= 500);
-- [v2] necesarios para los upserts y reglas de las tareas 5.2 y 5.5
CREATE UNIQUE INDEX lluvia_acum_unq ON lluvia_acumulados (campo_id, COALESCE(pluviometro_id, '00000000-0000-0000-0000-000000000000'::uuid), periodo_tipo, periodo);
CREATE UNIQUE INDEX cultivos_unq ON cultivos_campana (lote_id, campana, cultivo);
CREATE UNIQUE INDEX access_requests_one_pending ON access_requests (campo_id, user_id) WHERE status = 'pending';
CREATE UNIQUE INDEX notifications_dedupe ON notifications (dedupe_key) WHERE dedupe_key IS NOT NULL;
```

**Test:** después de migrar, verificar que existen las tablas y los índices consultando `pg_indexes`, y que insertar una lluvia duplicada (mismo campo y fecha, sin pluviómetro) tira el error `23505`.

Commit: `feat(db): add initial schema with postgis and trigram indexes`

### Tarea 1.3: Seed de geografía

**Archivos:**
- Crear: `apps/api/src/db/seed-geo.ts` y `apps/api/src/db/data/ar-admin-areas.json` (24 provincias y sus partidos o departamentos; fuente: Georef AR, datos abiertos)
- Test: `apps/api/test/geo.test.ts`. `GET /v1/admin-areas?country=AR&level=1` devuelve 24 registros; con `level=2&parent=<Buenos Aires>` devuelve 135.
- **[v2]** Seed de `countries`: AR (`campaign_start_month` 7), UY y PY (sin áreas todavía). `GET /v1/countries` devuelve los 3. El JSON de Georef se descarga una vez y se commitea; el seed no usa la red.

Commit: `feat(geo): seed argentina admin areas and expose lookup endpoints`

### Tarea 1.4: Manejo de errores uniforme

**Archivos:** `apps/api/src/http/errors.ts` (`AppError(code, status, message)`, `setErrorHandler`, mapeo de los `ZodError` a 400 `validation_error`), test `errors.test.ts`.

**[v2]** Se hace junto con la 1.1 (antes de cualquier ruta), porque todas las demás tareas devuelven errores con este formato.

Commit: `feat(api): add uniform error envelope`

### Tarea 1.5 **[v2, nueva]**: Puertos transversales y fábricas de test

El plan original usaba en las fases 3–5 cosas que recién se construían en las fases 6–7 (encolar emails, notificaciones, métricas). Esta tarea crea las interfaces y los fakes al principio para que las tareas siguientes no dependan entre sí.

**Archivos:**
- `modules/jobs/index.ts`: interfaz `Jobs { enqueue(name, data, opts?), schedule(name, cron, handler) }` + implementación `fake` (guarda en memoria; los tests preguntan `jobs.enqueued('send_email')`). pg-boss real llega en la 6.1.
- `modules/mailer/index.ts`: interfaz `send(template, to, data)` + driver `console` (escribe JSON en `.mail-outbox/`). Las plantillas reales llegan en la 6.1.
- `modules/notifications/notify.ts`: `notify(tx, userId, type, payload, dedupeKey?)` que inserta en `notifications`.
- `modules/usage/track.ts`: `track(userId, campoId, type)`, insert no bloqueante (si falla, log y sigue).
- `modules/storage/index.ts`: interfaz `putObject / getSignedUrl / deleteObject` + driver `local` + `assertKeyBelongsToCampo(key, campoId)`.
- `test/factories.ts`: `createUser({ verified, isAdmin })`, `loginAs(user)` (crea una sesión directo en la DB y devuelve la cookie), `createCampo(owner, overrides)` (usa el mismo service que `POST /campos`), `addMember(campo, user, role, expiresAt)`, `inject(app, opts)` que agrega el header CSRF y la cookie.

**Test:** cada fake con un test chico; `createCampo` deja el lote default y el responsable.

Commit: `feat(api): add ports for jobs, mail, notifications, usage, storage and test factories`

---

## Fase 2 — Auth

### Tarea 2.1: Registro

**Archivos:**
- Crear: `packages/shared/src/auth.ts` (`RegisterInput`: email, password ≥ 10 caracteres, nombre, actividad, acceptTerms: literal(true), aggregateDataOk: boolean)
- Crear: `apps/api/src/modules/auth/{routes,service,password}.ts`
- Test: `apps/api/test/auth/register.test.ts`

**Casos de test (escribirlos todos antes de implementar):**
- 201 + cookie `sid` httpOnly; el usuario queda guardado con el email en minúsculas; existe la fila en `consents` con la `terms_version` actual.
- 409 `email_taken` si el email ya existe (sin distinguir mayúsculas).
- 400 si `acceptTerms` no es `true`.
- `password_hash` empieza con `$argon2id$`.
- **[v2]** Rate limit en registro (el diseño lo pide): 5 por hora por IP → el 6º da 429.
- **[v2]** Si hay invitaciones pendientes para ese email, quedan disponibles para aceptar (ver 3.6).

Commit: `feat(auth): add registration with consent capture`

### Tarea 2.2: Login, logout, sesión, `/me`

**Archivos:** `modules/auth/session.ts` (`createSession` guarda `sha256(token)` y vence a los 30 días; `resolveSession` es un hook `onRequest` que setea `req.user`), tests `login.test.ts` y `me.test.ts`.

**Casos:** **[v2]** `PATCH /me` cambia nombre, teléfono, actividad, empresa y `aggregateDataOk` (este último crea una fila nueva en `consents`); login correcto → 200 + cookie; contraseña incorrecta → 401 `invalid_credentials` (mismo mensaje si el email no existe); `/me` sin cookie → 401; logout invalida la sesión en la DB; sesión vencida → 401. Rate limit: 10 intentos por minuto por IP en login → el 11º da 429.

Commit: `feat(auth): add login, logout and session resolution`

### Tarea 2.3: Verificación de email y reset de contraseña

**Archivos:** `modules/auth/tokens.ts` (token aleatorio de 32 bytes, se guarda el hash, un solo uso, con vencimiento), `modules/mailer/` (interfaz + driver `console` que escribe JSON en `.mail-outbox/`), tests.

**Casos:** al registrarse se envía el email de verificación (aparece en el outbox); `verify-email` con un token válido setea `email_verified_at`; reusar el token → 400; `forgot-password` responde 200 aunque el email no exista (no revela si la cuenta existe); con `reset-password` cambia la contraseña y se invalidan todas las sesiones.

Commit: `feat(auth): add email verification and password reset`

### Tarea 2.4: CSRF básico

Un hook rechaza con 403 toda mutación (POST/PUT/PATCH/DELETE) sin el header `X-Requested-With: campos` o con un `Origin` fuera de la allowlist. Hay test.

**[v2]** Se hace en la Fase 1 (junto con la 1.4), no después del registro: si se agrega al final, rompe todos los tests de mutaciones ya escritos. El helper `inject` de la 1.5 manda el header por defecto. Excepción: el `PUT` a la URL firmada del storage local.

Commit: `feat(auth): enforce csrf header and origin on mutations`

---

## Fase 3 — Campos y permisos

### Tarea 3.1: `authorize()`, el núcleo de permisos

**Archivos:**
- Crear: `apps/api/src/modules/access/authorize.ts`
- Test: `apps/api/test/access/authorize.test.ts`

```ts
export type Action =
  | 'campo.read_full' | 'campo.write_data' | 'novedad.create'
  | 'campo.edit' | 'campo.manage_access' | 'campo.delete';

const MATRIX: Record<Role, Action[]> = {
  responsable: ['campo.read_full','campo.write_data','novedad.create','campo.edit','campo.manage_access','campo.delete'],
  editor:      ['campo.read_full','campo.write_data','novedad.create'],
  lector:      ['campo.read_full','novedad.create'],
};

export async function getActiveRole(db: Db, userId: string, campoId: string): Promise<Role | null>
// SELECT role FROM campo_members WHERE ... AND (expires_at IS NULL OR expires_at > now())

export async function authorize(db: Db, userId: string, campoId: string, action: Action): Promise<Role>
// tira AppError('forbidden', 403) si no corresponde; 404 'not_found' si el campo no existe
```

**Test:** un test por cada celda de la matriz de la sección 5 del diseño (3 roles + sin acceso + acceso vencido × 6 acciones), generado con `it.each`. El acceso vencido se comporta igual que sin acceso.

Commit: `feat(access): add centralized role-based authorize`

### Tarea 3.2: Crear campo (+ lote default + responsable + ubicación pública)

**Archivos:**
- Crear: `packages/shared/src/campos.ts` (`CreateCampoInput`: name, countryCode, area1Id, area2Id, localidad, location {lat, lng}, superficieHa, comoLlegar?, contacto?, showResponsableName, hidden, modoLotes)
- Crear: `apps/api/src/modules/campos/{routes,service,public-location}.ts`
- Test: `test/campos/create.test.ts`, `test/campos/public-location.test.ts`

**`public-location.ts`:** `jitter(point, rng)` devuelve un punto a una distancia uniforme entre 1 y 3 km y en un rumbo aleatorio. El `rng` se inyecta para poder testearlo.

**Casos:**
- 201; en una transacción se crean el campo, el lote `is_default` llamado "Lote único" con la superficie del campo y el membership `responsable` del creador.
- `ST_Distance(location, location_public)` queda entre 1000 y 3000 m.
- Un usuario sin email verificado → 403 `email_not_verified`.
- Coordenadas fuera del país → 400 (validación con un bounding box del país en el MVP).
- **[v2]** `area2Id` que no es hijo de `area1Id`, o `area1Id` de otro país → 400.

Commit: `feat(campos): create campo with default lote and jittered public location`

### Tarea 3.3: Chequeo de duplicados

**Archivos:** `modules/campos/duplicates.ts`, ruta `POST /v1/campos/check-duplicates`, test.

```sql
SELECT id, name, localidad FROM campos
WHERE ST_DWithin(location, ST_MakePoint($lng,$lat)::geography, 2000)
  AND similarity(name, $name) > 0.4
ORDER BY similarity(name, $name) DESC LIMIT 5;
```
Se usa `location` real (es solo una comparación del lado del servidor), pero la respuesta se arma con `toPublicCampo`.

**Casos:** "La Esperanza" a 500 m de "La Esperansa" → la encuentra; a 5 km → no; nombre distinto a 100 m → no.

Commit: `feat(campos): warn about likely duplicate campos on create`

### Tarea 3.4: Ver, editar, borrar, listar los míos

**Archivos:** `modules/campos/serializers.ts` (`toPublicCampo`, `toFullCampo`), rutas, tests.

**Casos:**
- `GET /campos/:id` sin acceso → solo la ficha pública + `access: 'none'`. **Test explícito:** el JSON no contiene las claves `location`, `comoLlegar`, `contacto` ni `superficieHa` exacta; la superficie viene como `superficieRango`.
- **[v2]** La ficha pública sí incluye `ubicacionAprox` (el `location_public`, que usa el mapa de búsqueda), `superficieRango`, provincia y partido, y `responsableNombre` solo si `show_responsable_name`. El test verifica que `ubicacionAprox` ≠ `location`.
- Con solicitud pendiente → `access: 'pending'`.
- Campo `hidden` sin acceso → 404.
- `PATCH` editor → 403; responsable → 200. Si se cambia `location`, se regenera `location_public`.
- `DELETE` solo el responsable (soft delete con `deleted_at`, excluido de todas las consultas). **[v2]** Las solicitudes pendientes pasan a `cancelled` y, después del borrado, cualquier `GET` (completo o público) da 404.
- `GET /me/campos` → lista con mi rol y `expiresAt`.

Commit: `feat(campos): add read, update, delete and my-campos with public serializer`

### Tarea 3.5: Solicitudes de acceso

**Archivos:** `modules/access/requests.ts`, rutas, tests.

**Casos:**
- Crear una solicitud → 201; si ya hay una pendiente → 409; si ya tiene acceso vigente → 409, **[v2]** salvo que venza en 7 días o menos: es el "Pedí una extensión" del aviso de vencimiento (flujo 5 del diseño). Si se aprueba, se actualiza el `expires_at` del membership existente.
- **[v2]** Campo `hidden` o borrado → 404 (al oculto solo se entra por invitación).
- **[v2]** `GET /campos/:id/access-requests?status=pending` (solo el responsable), que el diseño lista y el plan no testeaba.
- **[v2]** El solicitante puede cancelar: `DELETE /access-requests/:id` → `cancelled`.
- Rate limit de 20 solicitudes por día por usuario.
- `POST /access-requests/:id/decision` `{ decision: 'approve'|'reject', role: 'lector'|'editor', expiresInDays: number|null }`, solo el responsable. Al aprobar, se crea o actualiza el `campo_member` con `expires_at` (por defecto 30 días para lector y null para editor).
- Se registra en `notifications` para el responsable (al crear) y para el solicitante (al decidir). El envío del email se encola (se verifica que se encoló el job con el fake de la 1.5; el envío real se testea en la fase 6). **[v2]** Si el campo tiene varios responsables, se avisa a todos.

Commit: `feat(access): add access requests with approval and expiry`

### Tarea 3.6: Miembros e invitaciones

**Casos:**
- Listar miembros (solo el responsable).
- Cambiar rol o vencimiento.
- Revocar.
- **No se puede quitar ni bajar al último responsable** → 409 `last_responsable`.
- Invitar un email con cuenta → acceso directo + notificación.
- Invitar un email sin cuenta → se crea la invitación y se encola el email. Al registrarse con ese email y aceptar el token, se crea el membership.
- Un token de invitación usado o vencido → 400.
- **[v2]** `POST /invitations/accept` requiere sesión y que el email de la cuenta coincida con el de la invitación (si no → 403 `invitation_email_mismatch`).
- **[v2]** Invitar a alguien que ya es miembro → actualiza rol y vencimiento, no duplica.

Commit: `feat(access): add member management and email invitations`

### Tarea 3.7: Aprobar con un clic desde el email

**Archivos:** `modules/access/decision-token.ts`, ruta `POST /v1/access-requests/decide-by-token` `{ token, decision, expiresInDays }`, test.

**[v2]** Falta en el original: la pantalla `/acceso/decidir` (8.4) tiene que mostrar un resumen antes de confirmar, así que se agrega `POST /v1/access-requests/preview-by-token { token }`, que devuelve solicitante (nombre, actividad, empresa), campo y mensaje **sin consumir el token** (es POST para que el token no quede en logs de URLs). Desde el email el rol siempre es `lector`.

**Casos:** un token válido aplica la decisión sin sesión iniciada; reusarlo → 400; vencido (más de 7 días) → 400; si la solicitud ya fue decidida en la app → 409.

Commit: `feat(access): allow one-click decision from email token`

---

## Fase 4 — Búsqueda

### Tarea 4.1: Búsqueda por texto y ubicación

**Archivos:** `modules/search/{routes,service}.ts`, `packages/shared/src/search.ts`, test `test/search.test.ts`.

```sql
SELECT c.*, 
  CASE WHEN $lat IS NOT NULL
       THEN ST_Distance(c.location_public, ST_MakePoint($lng,$lat)::geography) END AS dist_m,
  CASE WHEN $q IS NOT NULL THEN similarity(c.name, $q) END AS sim
FROM campos c
WHERE c.deleted_at IS NULL AND c.hidden = false
  AND ($q IS NULL OR immutable_unaccent(c.name) % immutable_unaccent($q) OR immutable_unaccent(c.localidad) ILIKE '%'||immutable_unaccent($q)||'%')  -- [v2] sin tildes
  AND ($lat IS NULL OR ST_DWithin(c.location_public, ST_MakePoint($lng,$lat)::geography, $radius_m))
  AND ($area1 IS NULL OR c.area1_id = $area1)
  AND ($area2 IS NULL OR c.area2_id = $area2)
ORDER BY sim DESC NULLS LAST, dist_m ASC NULLS LAST
LIMIT 20 OFFSET $offset;
```

**Casos:** **[v2]** "la union" encuentra "La Unión"; rate limit de 60 búsquedas por minuto por usuario (el diseño lo pide); encuentra con errores de tipeo; no devuelve los ocultos ni los borrados; la distancia sale redondeada a 5 km (`distanciaKmAprox`); el radio máximo es 200 km (400 si se supera); los resultados se serializan con `toPublicCampo`; se registra el `usage_event` `busqueda`.

**Test de rendimiento (marcado `@slow`, no corre en CI por defecto):** seed de 50k campos al azar en Argentina; p95 de 100 búsquedas < 150 ms.

Commit: `feat(search): search campos by name and approximate location`

### Tarea 4.2 **[v2, nueva]**: Test de regresión de privacidad

El diseño (sección 10) y los criterios de "MVP terminado" piden un test automático de que ningún endpoint público expone la ubicación exacta. El original solo lo cubría en `GET /campos/:id`.

**Archivo:** `test/privacy.test.ts`. Crea un campo con coordenadas conocidas y, como usuario sin acceso, llama a todos los endpoints que alguien sin acceso puede usar: búsqueda (texto y "cerca de mí"), `GET /campos/:id`, `check-duplicates`, `POST /campos/:id/access-requests`, `preview-by-token`, `GET /notifications` del solicitante. En cada JSON busca recursivamente las claves prohibidas (`location`, `comoLlegar`, `contactoNombre`, `contactoTelefono`, `superficieHa`, `lotes`) y cualquier par de números a menos de 500 m del punto real.

Se ejecuta al final (después de todas las rutas) y se mantiene: cada endpoint nuevo accesible sin permiso se agrega a la lista.

Commit: `test(privacy): assert no public endpoint leaks exact location`

---

## Fase 5 — Datos del campo

### Tarea 5.1: Utilidad de campaña

**Archivos:** `packages/shared/src/campana.ts`, test.

```ts
// campaignStartMonth: 1-12 (AR = 7)
export function campanaDe(fecha: Date, campaignStartMonth: number): string
// 2026-06-30 con 7 → "2025/26"; 2026-07-01 con 7 → "2026/27"
```
Casos: los bordes de inicio y fin y un inicio en enero (la campaña es el año calendario, "2026").

Commit: `feat(shared): add campaign period helper`

### Tarea 5.2: Lluvias con upsert idempotente y acumulados

**Archivos:** `modules/lluvias/{routes,service,acumulados}.ts`, `packages/shared/src/lluvias.ts`, tests.

**`PUT /campos/:id/lluvias/:lluviaId`**: el `lluviaId` lo genera el cliente. Si existe con el mismo id, se actualiza; si no, se inserta. Todo en una transacción:
1. upsert de la fila;
2. `recalcularAcumulados(tx, campoId, pluviometroId, [fechaVieja, fechaNueva])`, que recalcula con `SUM` y `COUNT` **solo** los períodos de mes, campaña y año tocados, y hace upsert en `lluvia_acumulados`.

**[v2] Regla aclarada:** los acumulados se calculan por `pluviometro_id` (null = lluvias cargadas al campo sin pluviómetro). No se suman distintos pluviómetros entre sí. La campaña usa el `campaign_start_month` del país del campo.

**Casos:**
- Lector → 403; editor → 200.
- Mandar el mismo PUT dos veces → una sola fila (idempotencia offline).
- Mismo campo y fecha con **otro** id → 409 `lluvia_duplicada_fecha` (el cliente ofrece "reemplazar").
- Acumulados: cargar 10 mm el 2026-03-05 y 20 mm el 2026-03-20 → el mes `2026-03` da 30, la campaña `2025/26` da 30 y el año `2026` da 30. Cambiar la fecha de la segunda a 2026-07-02 → marzo queda en 10, la campaña `2026/27` en 20 y el año 2026 sigue en 30.
- Borrar → se recalcula.
- `mm` = 600 → 400.
- `GET …/lluvias?desde&hasta` ordenado por fecha descendente; `GET …/acumulados?campana=2025/26` devuelve el total de la campaña y los 12 meses.

Commit: `feat(lluvias): add idempotent rain records with precomputed totals`

### Tarea 5.3: Pluviómetros

CRUD (requiere `write_data`). Al borrar un pluviómetro con lluvias → 409, salvo con `?moverA=<otro|campo>`. **[v2]** Al mover, se recalculan los acumulados del origen y del destino, y si en el destino ya hay una lluvia ese día → 409 `lluvia_duplicada_fecha` sin mover nada.

Commit: `feat(lluvias): add rain gauges per campo`

### Tarea 5.4: Lotes y modo lotes

**Casos:**
- Crear un lote con `geom` (Polygon GeoJSON) o `punto`; si hay polígono y no viene superficie, se calcula con `ST_Area(geom)/10000`.
- Polígono inválido (`ST_IsValid` falso) → 400.
- El lote default no se puede borrar mientras sea el único.
- **[v2] Aclarado:** al crear el primer lote real, el lote default se **renombra** de "Lote único" a "General" y sigue existiendo (los datos viejos no se pierden).
- Crear lotes requiere `modoLotes = true` (si no → 409 `modo_simple`).
- Al volver a modo simple, los lotes no se borran: solo se ocultan en la UI.

Commit: `feat(lotes): add lotes with polygon or point geometry`

### Tarea 5.5: Cultivos por campaña

CRUD en `/lotes/:id/cultivos`. Se valida que `fecha_cosecha >= fecha_siembra` y que `rinde_kg_ha` esté entre 0 y 30000. Un cultivo por lote, campaña y cultivo (permite doble cultivo: trigo/soja de segunda).

Commit: `feat(lotes): add crop records per campaign`

### Tarea 5.6: Storage y subidas firmadas

**Archivos:** `modules/storage/{index,r2,local}.ts`, ruta `POST /v1/uploads/sign` `{ campoId, kind: 'campo_foto'|'novedad_foto'|'analisis_pdf', contentType, sizeBytes }` **[v2]** (se separa la foto del campo, que requiere `campo.edit`, de la de novedad), test.

**Casos:** requiere `write_data` (o `novedad.create` para `novedad_foto`, o `campo.edit` para `campo_foto`); **[v2]** la URL se firma con `Content-Length` y `Content-Type` fijos para que R2 rechace un archivo más grande que el declarado; el driver local expone `PUT /v1/uploads/local/:key` solo en desarrollo y test; tipos permitidos: jpeg, png y webp (≤ 10 MB) y pdf (≤ 20 MB); la clave queda `campos/<campoId>/<kind>/<uuid>.<ext>`; en el driver local, un PUT a la URL firmada guarda el archivo. Las URLs de lectura se firman al serializar y vencen a los 10 minutos.

Commit: `feat(storage): add signed uploads with r2 and local drivers`

### Tarea 5.7: Análisis de suelo

CRUD en `/campos/:id/analisis-suelo`. El `lote_id` es obligatorio (en modo simple, el default). Rangos: pH 3–10, MO 0–20 %, P 0–500 ppm. `otros` es un jsonb validado con Zod (`Record<string, {valor:number, unidad:string}>`). `pdfKey` debe pertenecer al prefijo del campo.

Commit: `feat(suelo): add soil analysis records with pdf attachment`

### Tarea 5.8: Novedades

**Casos:** el lector puede crear; solo el autor o el responsable pueden editar o borrar; hasta 6 fotos; el listado se pagina por cursor (fecha descendente).

Commit: `feat(novedades): add field updates with photos`

### Tarea 5.9: Endpoint de ficha completa

**Archivos:** `modules/campos/ficha.ts`, ruta `GET /v1/campos/:id/ficha`, test.

Requiere `campo.read_full`. Arma con `Promise.all`: el campo completo, los lotes con su cultivo de la campaña actual, el último análisis por lote, las últimas 60 lluvias, los acumulados de la campaña actual y la anterior, y las últimas 20 novedades. Devuelve un `generatedAt`, más los headers `ETag` **[v2]** (calculado sobre los datos sin `generatedAt`, si no cambia en cada request) y `Cache-Control: private, no-cache`; con `If-None-Match` igual responde 304. Registra el `usage_event` `ficha_vista`.

**Test de rendimiento (`@slow`):** campo con 10 lotes, 3000 lluvias y 50 análisis → p95 < 200 ms.

Commit: `feat(campos): add single-call full ficha endpoint`

---

## Fase 6 — Avisos, jobs y email

### Tarea 6.1: pg-boss y driver de email

**Archivos:** **[v2]** `modules/jobs/pgboss.ts` (implementa la interfaz `Jobs` de la 1.5; arranca pg-boss en el proceso de la API en el MVP; worker separado más adelante), `modules/mailer/{resend,templates}.ts`, tests. Los links de los emails usan `WEB_ORIGIN` de la config.

Plantillas en español: `verify_email`, `reset_password`, `access_requested` (con 3 botones: aprobar 30 días, aprobar sin vencimiento, rechazar; cada uno a la pantalla de confirmación de la web con el token), `access_decided`, `invitation`, `access_expiring`.

**Test:** encolar `access_requested` → el worker lo procesa → aparece en `.mail-outbox/` con los links correctos. Reintentos: 3 con backoff.

Commit: `feat(notifications): send transactional emails via job queue`

### Tarea 6.2: Notificaciones in-app

`GET /v1/notifications?unread=true`, `POST /v1/notifications/read { ids | all }`. Hay test.

Commit: `feat(notifications): add in-app notification inbox`

### Tarea 6.3: Job diario de vencimientos

Cron de pg-boss a las `0 11 * * *` UTC (08:00 ART). Busca los memberships con `expires_at` entre now()+3d y now()+4d y les manda notificación + email "tu acceso a X vence el dd/mm". La idempotencia es por (membership, fecha de vencimiento): **[v2]** `dedupe_key = 'expiring:<campoId>:<userId>:<expires_at ISO>'` en `notifications`; si el insert choca, no se manda el email.

**Test:** con el reloj inyectado → avisa una sola vez.

Commit: `feat(access): notify members before access expires`

---

## Fase 7 — Moderación y métricas

### Tarea 7.1: Reportes + panel admin (API)

`POST /campos/:id/reportes` (cualquier usuario logueado, límite de 5 por día). `GET /admin/reportes?status=abierto`, `PATCH /admin/reportes/:id { status, nota }` (solo `is_admin`; si no → 403). Acción del admin: "transferir responsable" (le asigna el rol `responsable` a otro usuario) y "ocultar campo". **[v2]** "Transferir" agrega al nuevo responsable y quita al anterior en una transacción, así la regla del último responsable no lo bloquea.

Commit: `feat(moderation): add campo reports and admin review`

### Tarea 7.2: Métricas de uso

**[v2]** `track()` ya existe desde la 1.5; esta tarea verifica que cada evento se registre donde corresponde. Eventos: `busqueda`, `ficha_vista`, `acceso_solicitado`, `acceso_aprobado`, `lluvia_cargada`, `analisis_cargado`. Endpoint admin `GET /admin/usage/summary?desde&hasta`: usuarios activos, fichas vistas por actividad y campos accedidos por profesional.

Commit: `feat(usage): track product usage events`

### Tarea 7.3: Seed de desarrollo

`apps/api/src/db/seed.ts`: 3 usuarios (responsable verificado, muestreador verificado, admin), 5 campos en Pergamino, Junín y Tandil, 2 años de lluvias generadas, lotes con polígonos, 2 análisis y 1 solicitud pendiente. `pnpm db:seed` y `pnpm db:reset` (solo si `NODE_ENV !== 'production'`, si no aborta). **[v2]** Credenciales fijas y documentadas en `CLAUDE.md`: los tests de Playwright de la fase 8 las usan.

Commit: `chore(db): add development seed data`

---

## Fase 8 — PWA (web)

> Convención: los componentes viven en `apps/web/src/features/<dominio>/`. El cliente HTTP tipado está en `apps/web/src/lib/api.ts` (fetch + `credentials: 'include'` + header CSRF + parseo con los esquemas de `@campos/shared`). Los textos van con `next-intl` (`messages/es-AR.json`) desde el principio.

### Tarea 8.1: Base de la web

Layout, i18n `es-AR`, cliente API, `AuthProvider` (`GET /me`) y guard de rutas. Test: Vitest para `api.ts` (agrega el header y tira `ApiError` con el `code`).
**[v2]** También, para que las tareas 8.2–8.9 corran en paralelo sin pisarse:
- **Mapa de rutas** fijo en `src/lib/routes.ts` (`/`, `/buscar`, `/campos/nuevo`, `/campos/[id]`, `/campos/[id]/editar`, `/campos/[id]/accesos`, `/campos/[id]/lluvias/nueva`, …) con páginas vacías ("pendiente"): cada tarea reemplaza solo las suyas.
- Mensajes i18n en un archivo por feature (`messages/es-AR/<feature>.json`), combinados al cargar.
- Componente base `<Mapa>` (MapLibre) en `src/components/map/`, con el proveedor de teselas en la config. **Decisión pendiente:** el plan solo nombra Esri World Imagery (satélite), que exige atribución y tiene condiciones de uso; falta elegir el mapa base (por ejemplo MapTiler o Protomaps).
- Fixture de Playwright `loginAs('responsable' | 'muestreador' | 'admin')` con los usuarios del seed, y el job `e2e` en CI.
- `src/lib/offline/db.ts` con el esquema Dexie (`fichas`, `outbox`) vacío, para que 9.2 y 9.3 no compitan por ese archivo.
Commit: `feat(web): add app shell, i18n and typed api client`

### Tarea 8.2: Auth (pantallas)

Registro (actividad, términos y casilla de datos agregados), login, recuperar y resetear contraseña, verificar email.
Test con Playwright: registro → email en el outbox → verificar → login.
Commit: `feat(web): add auth screens`

### Tarea 8.3: Inicio y búsqueda

Inicio con "Mis campos" y "Con acceso" (con un badge "vence en N días"). Búsqueda: input con debounce de 300 ms, botón "Cerca de mí" (geolocalización), filtros de provincia y partido, vista lista/mapa (MapLibre, círculos de 5 km sobre `location_public`).
Test con Playwright: el muestreador busca "esperansa" y encuentra "La Esperanza".
Commit: `feat(web): add home and campo search`

### Tarea 8.4: Ficha pública y solicitud de acceso

Ficha pública, modal "Solicitar acceso" con mensaje, estado "pendiente".
Pantalla `/acceso/decidir?token=…` con un resumen de la solicitud (**[v2]** vía `preview-by-token`), la elección de vencimiento y la confirmación.
**[v2]** Botón "Reportar" en la ficha pública (tipos `es_mio`, `falso`, `duplicado`, `otro`) y "Cancelar solicitud" si está pendiente.
Test con Playwright, flujo completo: el muestreador solicita → el responsable abre el link del outbox → aprueba → el muestreador ve la ficha completa.
Commit: `feat(web): add public ficha and access request flow`

### Tarea 8.5: Crear y editar campo

Asistente: mapa (marcar punto, con satélite de Esri World Imagery) → datos → aviso de duplicados → modo simple o modo lotes → oculto sí o no. **[v2]** En el aviso de duplicados: "Es este, pedir acceso" y "Es mío, reportar" (crea un reporte `es_mio`).
Test con Playwright: crear un campo y que aparezca en "Mis campos".
Commit: `feat(web): add campo creation wizard with duplicate warning`

### Tarea 8.6: Ficha completa

Pestañas Resumen, Lluvias (tabla + gráfico de barras mensual por campaña), Lotes (mapa con polígonos + cultivo actual), Suelo (tabla por lote + link al PDF) y Novedades (feed). En modo simple se ocultan la pestaña Lotes y los selectores de lote.
Commit: `feat(web): add full campo ficha with tabs`

### Tarea 8.7: Formularios de carga

Lluvia (formulario de un paso: hoy, mm, pluviómetro), **[v2]** gestión de pluviómetros (faltaba en la web), lote (dibujar el polígono con Terra Draw o marcar el punto), cultivo, análisis de suelo (con subida del PDF por URL firmada) y novedad (con fotos comprimidas en el cliente a ≤ 1600 px).
Commit: `feat(web): add data entry forms`

### Tarea 8.8: Gestión de accesos

Pantalla con las solicitudes pendientes (aprobar o rechazar con su vencimiento), los miembros (cambiar rol o vencimiento, revocar) y el formulario de invitación.
Commit: `feat(web): add access management screen`

### Tarea 8.9: Notificaciones y admin

Campanita con contador, lista de notificaciones, pantalla `/admin/reportes`.
Commit: `feat(web): add notifications and admin reports`

---

## Fase 9 — Offline

### Tarea 9.1: PWA instalable

Serwist: manifest (nombre, íconos, `display: standalone`, theme color), precarga del app shell, página offline de respaldo.
Verificación: Lighthouse da "installable".
Commit: `feat(web): make app installable as pwa`

### Tarea 9.2: Caché de fichas en IndexedDB

**Archivos:** `apps/web/src/lib/offline/db.ts` (Dexie: tablas `fichas` [campoId, data, savedAt, etag] y `outbox`), `useFicha(campoId)`, que lee primero de IndexedDB, muestra la ficha y revalida con `If-None-Match`.
Banner "Sin conexión · datos al dd/mm hh:mm".
Si el acceso vence o se revoca (403 al revalidar), se borra la ficha local. **[v2]** También con 404 (campo borrado), y **al cerrar sesión se borra toda la base local** (es un dispositivo que se puede compartir en el campo).
Test con Playwright: abrir una ficha → `setOffline(true)` → recargar → la ficha se ve.
Commit: `feat(web): cache opened fichas for offline viewing`

### Tarea 9.3: Outbox de lluvias offline

Al guardar una lluvia sin conexión, se encola en `outbox` con un `crypto.randomUUID()` y la UI la muestra como "pendiente de envío". Al volver `online` (y al abrir la app) se hace flush en orden con `PUT`. Si la respuesta es 409 por fecha duplicada, se muestra la resolución: reemplazar o descartar.
Test con Playwright: offline → cargar 12 mm → online → aparece en la API una sola vez, aunque se fuerce un doble flush.
Commit: `feat(web): queue offline rain entries and sync on reconnect`

---

## Fase 10 — Deploy

### Tarea 10.1: Infra

- DB: Neon (región São Paulo) con PostGIS y pg_trgm habilitados, o Railway Postgres. Se elige al hacer la tarea, según si Neon tiene PostGIS disponible en esa región en ese momento.
- API: Railway o Fly.io (región `gru`), con Dockerfile multi-stage y un comando de migración en el release.
- Web: Vercel.
- R2: bucket privado + CORS solo para el dominio de la web.
- Resend: dominio verificado (SPF/DKIM).
- Variables documentadas en `.env.example`.

Commit: `ci(deploy): add api dockerfile and release migrations`

### Tarea 10.2: Smoke test post-deploy

Script `pnpm smoke --url=<staging>`: health, registro de un usuario efímero, búsqueda. **Solo contra staging.**
Commit: `ci(deploy): add staging smoke test`

### Tarea 10.3: Documentos legales

Términos y condiciones + política de privacidad (versión `2026-12`), que incluyan explícitamente el uso de datos agregados y anonimizados. **Los tiene que revisar un abogado antes del lanzamiento**: la redacción de la app es solo un borrador.
Commit: `docs(legal): add draft terms and privacy policy`

---

## Criterios de "MVP terminado"

- [ ] Un responsable crea un campo en modo simple, carga lluvias y un análisis con PDF.
- [ ] Un muestreador lo encuentra con un error de tipeo o "cerca de mí", pide acceso, el responsable aprueba desde el email y el muestreador ve la ficha.
- [ ] El muestreador abre la ficha sin señal y la ve; el encargado (editor) carga una lluvia sin señal y se sincroniza.
- [ ] El acceso de un lector vence solo a los 30 días y recibe el aviso 3 días antes.
- [ ] Ningún endpoint público expone la ubicación exacta (test automatizado).
- [ ] La matriz de permisos está completa y en verde en CI.
- [ ] Búsqueda p95 < 150 ms y ficha p95 < 200 ms en las pruebas de carga.

---

## Cambios de la v2

**Errores de orden (bloqueaban la paralelización):**
1. Las tareas 3.5, 3.6, 4.1 y 5.9 encolaban emails, creaban notificaciones y registraban métricas, pero esos módulos se construían en las fases 6 y 7. Se agrega la **Tarea 1.5** con interfaces y fakes al principio.
2. El CSRF (2.4) se agregaba después del registro y rompía los tests de mutaciones anteriores. Pasa a la Fase 1.
3. Los tests compartían una sola base `campos_test`: con varios workers o varios subagentes, chocaban. Ahora hay una base por worker clonada de un template (1.1).

**Huecos respecto del diseño:**
4. Faltaba `PATCH /me` (2.2), `GET /countries` y el seed de países (1.3), el rate limit de registro y de búsqueda (2.1, 4.1), y el listado `GET /campos/:id/access-requests` (3.5).
5. La pantalla de aprobar desde el email necesita ver la solicitud antes de decidir: se agrega `preview-by-token` (3.7).
6. El aviso "Pedí una extensión" chocaba con la regla "si ya tiene acceso → 409": ahora se permite pedir si vence en 7 días o menos (3.5).
7. El test "ningún endpoint público expone la ubicación" solo cubría un endpoint: se agrega la **Tarea 4.2**.
8. La ficha pública no decía qué incluye: se agregan `ubicacionAprox` (la necesita el mapa) y `responsableNombre` condicional (3.4).
9. Web: faltaban el botón de reportar, "es mío" en duplicados, cancelar solicitud y la gestión de pluviómetros (8.4, 8.5, 8.7).
10. Offline: al cerrar sesión no se borraba la base local (9.2).

**Esquema (1.2):** se agregan `campos.deleted_at`, el vencimiento del token de invitación, `notifications.dedupe_key`, `unaccent`, y los índices únicos de acumulados, cultivos y solicitudes pendientes, que el plan usaba en upserts y reglas pero no creaba.

**Ambigüedades resueltas (revisar si no estás de acuerdo):**
- Los acumulados de lluvia son por pluviómetro; no se suman distintos pluviómetros (5.2).
- El lote default se renombra de "Lote único" a "General" al crear el primer lote real (5.4).
- Desde el email siempre se aprueba como `lector` (3.7).
- La foto del campo (requiere `campo.edit`) y la de novedad (`novedad.create`) son tipos de subida distintos (5.6).

**Stack:** Node 24 LTS en vez de 22, pnpm 10, Next.js 16 (Turbopack por defecto; Serwist tiene integración para Turbopack). Drizzle: la lectura de `geography` va con `ST_AsGeoJSON` en el select, no con `customType`.

**Sigue abierto:** el proveedor del mapa base (8.1) y el hosting de la DB (10.1, ya lo dejaba abierto el original).

---

## Ejecución en paralelo

### Reglas para cada subagente

- Trabaja en su propio **git worktree y rama** (`task/<id>`), con su propia base de test (la 1.1 lo resuelve). No toca `main`.
- Solo edita los archivos de su tarea. Las rutas se registran solas (autoload), los esquemas compartidos van en su propio archivo (`packages/shared/src/<dominio>.ts`) y los textos de la web en `messages/es-AR/<feature>.json`.
- **No genera migraciones.** Si necesita cambiar el esquema, se frena y lo informa.
- Antes de terminar: `pnpm lint && pnpm typecheck && pnpm --filter <app> test` en verde. Entrega la rama con un commit por tarea.
- Quien coordina hace merge a `main` de a una rama, corre la suite completa y recién después lanza la ola siguiente.

### Olas

Cada fila de una ola es **un subagente**. Los de una misma ola no dependen entre sí.

**Ola 0 — columna vertebral (1 agente, en serie).** Todo lo demás depende de esto.
| Agente | Tareas | Entrega |
|---|---|---|
| A0 | 0.1, 0.2, 0.3, 0.4, 1.1, 1.4, 2.4 (CSRF), 1.2, 1.5, 3.1 (`authorize`), 2.2 solo `session.ts` (crear y resolver sesión), 3.2 (crear campo + `toPublicCampo`/`toFullCampo`), 5.1 (`campanaDe`) | Repo andando, esquema completo, fábricas de test, permisos y creación de campo |

**Ola 1 — API por dominio (11 agentes en paralelo).**
| Agente | Tareas | Depende de |
|---|---|---|
| A1 Auth | 2.1, resto de 2.2 (rutas login/logout/`/me`/`PATCH /me`), 2.3 | Ola 0 |
| A2 Geo | 1.3 | Ola 0 |
| A3 Campos | 3.3, 3.4 | Ola 0 |
| A4 Solicitudes | 3.5, 3.7 | Ola 0 |
| A5 Miembros | 3.6 | Ola 0 |
| A6 Búsqueda | 4.1 | Ola 0 |
| A7 Lluvias | 5.2, 5.3 | Ola 0 |
| A8 Lotes | 5.4, 5.5 | Ola 0 |
| A9 Storage | 5.6 (ruta `uploads/sign` + driver R2) | Ola 0 |
| A10 Email y jobs | 6.1 (pg-boss real, Resend, plantillas), 6.2 | Ola 0 |
| A11 Moderación | 7.1, 7.2 | Ola 0 |
| A12 Legal | 10.3 (borrador) | nada |
| W0 Web base | 8.1, 9.1 | Ola 0 (usa los esquemas de `shared`) |

Nota: A3 y A4 tocan dos archivos de `modules/campos` y `modules/access` respectivamente; están separados por módulo y no se pisan. A4 y A5 comparten `modules/access/`, pero en archivos distintos (`requests.ts`, `decision-token.ts` contra `members.ts`, `invitations.ts`).

**Ola 2 — API que cruza dominios (4 agentes).**
| Agente | Tareas | Depende de |
|---|---|---|
| B1 Suelo | 5.7 | A9 |
| B2 Novedades | 5.8 | A9 |
| B3 Vencimientos | 6.3 | A10 |
| B4 Seed | 7.3 | toda la Ola 1 |

**Ola 3 — cierre de la API (2 agentes).**
| Agente | Tareas | Depende de |
|---|---|---|
| C1 Ficha | 5.9 | A7, A8, B1, B2 |
| C2 Privacidad | 4.2 | Ola 1 y 2 |

**Ola 4 — pantallas (7 agentes).** Todas dependen de W0, B4 (seed) y de las rutas de la API que usan.
| Agente | Tareas |
|---|---|
| D1 | 8.2 Auth |
| D2 | 8.3 Inicio y búsqueda |
| D3 | 8.4 Ficha pública y solicitud |
| D4 | 8.5 Crear y editar campo |
| D5 | 8.6 Ficha completa (necesita C1) |
| D6 | 8.7 Formularios de carga |
| D7 | 8.8 Accesos + 8.9 Notificaciones y admin |

**Ola 5 — offline (2 agentes).**
| Agente | Tareas | Depende de |
|---|---|---|
| E1 | 9.2 Caché de fichas | D5 |
| E2 | 9.3 Outbox de lluvias | D6 |

**Ola 6 — deploy (con la persona, no automático).** 10.1 y 10.2 necesitan cuentas y credenciales reales (Neon/Railway, Fly, Vercel, R2, Resend), así que no se lanzan como subagentes sin supervisión.

**Camino crítico:** Ola 0 → A9 → B1/B2 → C1 → D5 → E1. Con la Ola 0 bien hecha, son 6 pasos en serie en lugar de ~45 tareas.

---

## Adenda (2026-12-13, pedido de Tomas): entorno local espejo de producción

**Requisito:** todo el stack se levanta en local con un solo comando y se comporta como producción, para poder probar de punta a punta sin cuentas externas. Las suites de las olas siguientes (API y Playwright) corren contra ese entorno.

### Tarea 0.5: `pnpm stack:up` — stack local completo

- `docker-compose.yml` con tres perfiles de servicios: `db` (PostGIS 16, igual que prod), `api` (Dockerfile multi-stage, el mismo que va a usar el deploy 10.1, con migraciones al arrancar) y `web` (build de producción de Next.js, no `next dev`, para probar el service worker y el modo offline de verdad).
- Equivalentes locales de los servicios externos, con la **misma interfaz** que en prod:
  - Email: driver `console` + una bandeja web local (Mailpit en el compose, SMTP) para abrir los links de aprobación y verificación. El driver `smtp` solo se usa en local; en prod es Resend.
  - Archivos: MinIO en el compose, con la API S3 y URLs firmadas, ejercitando el **mismo driver R2/S3** de prod (cambia solo el endpoint y las credenciales). El driver `local` en disco queda para tests unitarios.
  - Mapas: proveedor de teselas configurable por env; en local, un servidor de teselas raster simple o el proveedor definitivo con una clave de desarrollo.
  - Jobs: pg-boss real sobre el mismo Postgres.
- Comandos: `pnpm stack:up` (levanta todo, migra y siembra), `pnpm stack:down`, `pnpm stack:reset` (borra volúmenes, solo local), `pnpm stack:logs`.
- `.env.local.example` con todas las variables y un test de humo `pnpm stack:smoke` (health, registro, búsqueda, subida firmada a MinIO, email en la bandeja).
- **Paridad documentada:** una tabla en `CLAUDE.md` con "qué es igual a prod" y "qué cambia" (email, storage, dominio/HTTPS, mapas).
- Playwright (8.x, 9.x) apunta a `http://localhost:3000` del stack, no a un servidor ad hoc.
- Nota de entorno: Docker no corre en el entorno de desarrollo remoto de los agentes (el daemon está caído), así que esta tarea se escribe y se revisa ahí, pero **se verifica corriéndola en la máquina de Tomas** (o en CI).

Commit: `chore(stack): add full local stack mirroring production`

## Estado después de la Ola 1

Hechas y mergeadas: 0.x, 1.x, 2.x, 3.x, 4.1, 5.1–5.6, 6.1, 6.2, 7.1, 7.2 (solo resumen), 8.1, 9.1, 10.3 (borrador). Quedan: 0.5, 4.2, 5.7, 5.8, 5.9, 6.3, 7.3, el cableado de integración (abajo) y las pantallas 8.2–8.9, 9.2, 9.3.

**Cableado de integración pendiente (de los reportes de la Ola 1):**
1. `claimPendingInvitations` (A5) se llama desde `verify-email` y el registro (A1).
2. Los emails `access_decided` y `access_expiring` tienen que llevar `campoId` (A4, A5, 6.3).
3. Eventos de uso: `ficha_vista` (5.9), `analisis_cargado` (5.7).
4. El acceso directo a una cuenta existente (A5) hoy no manda email.
