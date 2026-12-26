# Red de Campos

PWA donde el responsable de un campo carga datos (lluvias, lotes, cultivos, suelo, novedades) y los profesionales buscan el campo, piden acceso y consultan la información, también offline.

Documentos de referencia: diseño `2026-12-13-red-de-campos-design.md` y plan `plan/2026-12-13-red-de-campos-mvp-v2.md` (el v2 manda).

## Estructura

- `apps/api`: Fastify 5 + TypeScript + Drizzle + PostgreSQL/PostGIS.
- `apps/web`: Next.js 16 (App Router). Solo el scaffold en la Ola 0.
- `packages/shared`: esquemas Zod. Paquete interno sin build, `exports: { "./*": "./src/*.ts" }`, se importa como `@campos/shared/<dominio>`. No hay `index.ts` común: cada dominio agrega su archivo.

## Reglas de oro

- Las rutas viven en `apps/api/src/modules/*/routes.ts` y se registran solas con `@fastify/autoload`. No se edita `app.ts` para sumar un módulo.
- El esquema de Drizzle (`apps/api/src/db/schema/*.ts`) es el único que genera migraciones. Las tareas posteriores no corren `db:generate`; si falta una columna, se frena y se avisa.
- Permisos solo vía `authorize()` (`modules/access/authorize.ts`).
- Tests: una base por worker de Vitest (`campos_test_<VITEST_POOL_ID>`), clonada de `campos_template`, que se migra una vez en `test/global-setup.ts`.
- Commits: Conventional Commits en inglés con scope, un commit por tarea.

## Local run & QA

- Arranque: `docker compose up -d db && pnpm db:migrate && pnpm db:seed && pnpm dev`
- Puertos: API `3001`, web `3000`, DB `5432`.
- Seed: `pnpm db:seed` (idempotente) siembra geografía y datos de desarrollo: 5 campos (Pergamino, Junín, Tandil; 2 en modo lotes con polígonos), 2 años de lluvias con acumulados, cultivos por campaña, 2 análisis de suelo, 1 solicitud de acceso pendiente (muestreador → Los Tres Ceibos) 1 acceso del muestreador a El Ombú que vence en 3 días y medio (para probar el aviso) y 1 acceso sin vencimiento a La Esperanza, 2 visitas del muestreador a El Ombú (bitácora) (cerca de El Ombú, para probar `/recorrido` con dos paradas). No envía emails.
- Credenciales de seed (emails ya verificados, contraseña `campos-dev-2026`): `responsable@campos.test` (dueño de los 5 campos), `muestreador@campos.test`, `admin@campos.test` (admin). Definidas en `apps/api/src/db/seed.ts`; las usa e2e vía `apps/web/e2e/seed-users.ts` y un test verifica que coincidan.
- Mapas: proveedor de prod = ArcGIS Location Platform (Esri), `NEXT_PUBLIC_ARCGIS_API_KEY` (mapa base raster `arcgis/outdoor` + satélite World Imagery, botón "Satélite" en `<Mapa>`). Lógica en `apps/web/src/components/map/providers.ts`. Sin clave se usan OSM/Esri públicos, que no admiten tráfico de producción.
- `pnpm db:reset`: borra los esquemas `public` y `drizzle`, migra y siembra. Aborta con `NODE_ENV=production` o si `DATABASE_URL` no apunta a localhost.

- Para probar de punta a punta como en prod, usar el stack completo (sección siguiente). Servicios sandbox del modo `pnpm dev`: mailer en modo `console` (los emails se escriben en `apps/api/.mail-outbox/`); storage en modo `local` (`apps/api/.uploads/`).
- No ejecutar: envío real de emails (`MAIL_DRIVER=resend`), subidas a Vercel Blob real (`STORAGE_DRIVER=blob`), comandos contra la `DATABASE_URL` de producción, `pnpm db:reset` fuera de local.

## Stack local completo (`pnpm stack:up`)

Levanta con un comando todo lo que corre en prod, más equivalentes locales de los servicios externos: `db` (PostGIS 16), `api` (`apps/api/Dockerfile`, migra y siembra países/áreas al arrancar, luego `pnpm db:seed`), `web` (`apps/web/Dockerfile`, build de producción con `next start`, no `next dev`), `minio` (+ `minio-init`, crea el bucket) y `mailpit`. Requiere Docker en marcha.

- `pnpm stack:up` · `pnpm stack:down` · `pnpm stack:reset` (borra volúmenes; solo local) · `pnpm stack:logs [servicio]` · `pnpm stack:smoke` (health, web + rewrite, registro, email en Mailpit, verificación, campo, búsqueda, subida firmada a MinIO).
- URLs: web `http://localhost:3000`, API `http://localhost:3001`, Mailpit `http://localhost:8025`, consola MinIO `http://localhost:9001`, S3 `http://localhost:9000`. Variables opcionales: `.env.local.example` (copiar a `.env.local`).
- El rewrite `/api/*` de la web se resuelve en el BUILD (`API_URL`, build arg del Dockerfile web, `http://api:3001` en el compose). Cambiarlo exige `docker compose build web`.
- Playwright apunta a `http://localhost:3000` del stack (`E2E_NO_WEBSERVER=1 pnpm --filter web test:e2e`).
- Verificado en la máquina de Tomas (Windows 11 + Docker Desktop, 2026-12-13): `stack:up` + `stack:smoke` OK.
- MinIO usa imágenes de Chainguard (`cgr.dev/chainguard/minio`, `cgr.dev/chainguard/minio-client:latest-dev`): `minio/minio` y `minio/mc` ya no existen en Docker Hub.
- `.gitattributes` fuerza LF en `*.sh`: con CRLF (checkout en Windows) el initdb de Postgres falla con exit 126.
- El seed del stack corre con `NODE_ENV=development` porque la API del compose corre en `production` y el seed se niega.

### Paridad con producción

| Aspecto         | Igual a prod                                                                                           | Cambia en el stack local                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API             | Mismo Dockerfile (`apps/api/Dockerfile`), `NODE_ENV=production`, migra al arrancar, cola de jobs en DB | Hostnames de la red de Docker; sin balanceador                                                                                                                                                                                                                             |
| Web             | Build de producción (`next build` + `next start`), service worker y modo offline reales                | `API_URL=http://api:3001` en vez del dominio de prod                                                                                                                                                                                                                       |
| Base de datos   | PostGIS 16-3.4, mismas migraciones, mismo esquema                                                      | Credenciales `campos/campos`, volumen local, puerto 5432 expuesto                                                                                                                                                                                                          |
| Jobs            | Tabla `jobs` en el mismo Postgres (`modules/jobs/db.ts`)                                               | -                                                                                                                                                                                                                                                                          |
| Email           | Mismas plantillas, mismos jobs `send_email` y reintentos                                               | Driver `smtp` (nodemailer) hacia Mailpit en vez de Resend; sin SPF/DKIM, nada sale a internet                                                                                                                                                                              |
| Archivos        | Mismo puerto `Storage`, URLs firmadas que vencen, bucket/store privado, subida directa del navegador   | Prod usa Vercel Blob (`blob`); el stack usa el driver S3 (`r2`) contra MinIO: `R2_ENDPOINT=http://minio:9000`, `R2_FORCE_PATH_STYLE=true` y `R2_PUBLIC_ENDPOINT=http://localhost:9000` (host con el que se firma para el navegador); credenciales de MinIO; sin CORS de R2 |
| Dominio / HTTPS | Mismo `WEB_ORIGIN`/CSRF/allowlist de orígenes                                                          | `http://localhost`, sin TLS (la cookie `Secure` funciona en `localhost` en Chrome/Firefox; Safari puede rechazarla) y sin CDN                                                                                                                                              |
| Mapas           | Mismo componente `<Mapa>` y proveedor configurable por env                                             | Sin `NEXT_PUBLIC_ARCGIS_API_KEY`: OSM y World Imagery públicos (solo dev); con ella, igual que prod                                                                                                                                                                        |

## Cómo correr los tests

```
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter api test            # solo la API
pnpm --filter api test authorize  # un archivo
```

Variables: `DATABASE_URL` (desarrollo) y `DATABASE_URL_TEST` (tests; por defecto `postgres://campos:campos@localhost:5432/campos_test`). Los tests necesitan un usuario con permiso `CREATEDB` (crean `campos_template` y `campos_test_<worker>`).

## Entorno sin Docker (cómo se hizo en la Ola 0)

En el entorno de la Ola 0 el daemon de Docker no corría (`docker info` falla), así que se usó Postgres local:

- Se instaló `postgresql-16-postgis-3` por apt y se actualizó `postgresql-16` a 16.16 (con 16.15 PostGIS falla con `undefined symbol: heap_datum_check`).
- `sudo ./scripts/local-db.sh` crea el rol `campos` (superusuario, pass `campos`) y las bases `campos` y `campos_test` con las extensiones (`docker/initdb/01-extensions.sql`). Es el equivalente local de `docker compose up -d db`.
- `docker-compose.yml` y `docker/initdb/*` NO se pudieron ejecutar acá (solo `docker compose config`); revisarlos la primera vez que se use Docker.
- Los tests funcionan con cualquiera de los dos: `DATABASE_URL_TEST` (default `postgres://campos:campos@localhost:5432/campos_test`) solo define servidor y credenciales; las bases `campos_template` y `campos_test_<worker>` se crean solas.

## Convenciones de la API (Ola 0)

- Imports sin extensión (`'../auth/session'`). Las rutas se cargan con `@fastify/autoload` (`src/modules/**/routes.ts`, prefijo `/v1`); en Vitest autoload está en `server.deps.inline` para que su `import()` pase por Vite (si no, Node nativo no resuelve los imports sin extensión y duplica módulos como `AppError`).
- Errores: `throw new AppError(code, status, message)` o dejar subir un `ZodError` (→ 400 `validation_error`). Forma: `{ error: { code, message, details? } }`.
- Rutas protegidas: `requireUser(req)` (401). Permisos: `authorize(db, userId, campoId, action)`; nunca consultar datos de un campo sin pasar por ahí.
- Lecturas de `geography`: `geoJson(col)` en el select (el driver devuelve EWKB); escritura con el `customType` (GeoJSON) o `makePoint(lng, lat)`.
- Métricas: `app.track(userId, campoId, type)` (no bloqueante, no hace falta `await`). Notificaciones: `notify(tx, userId, type, payload, dedupeKey?)`.
- Campos: usar `selectCampos(db)` / `getCampoRow(db, id)` (`modules/campos/queries.ts`) y los serializers `toPublicCampo` / `toFullCampo`. Nunca devolver una fila de `campos` cruda.
- Datos públicos configurables: `campos.datos_publicos` (`nada` default | `lluvias` | `basicos`) lo elige el responsable; `GET /v1/campos/:id/publico` (`modules/campos-publicos`) devuelve solo lluvias (+ nombres de cultivos en `basicos`) a quien no tiene acceso, 403 `datos_no_publicos` con `nada`. Lista blanca: nunca ubicación exacta, lotes, análisis, novedades ni nombres de pluviómetros.
- Migraciones: `pnpm db:generate` (drizzle-kit + `scripts/fix-geography.mjs`, que des-entrecomilla el tipo `geography(...)`). Solo el esquema genera migraciones.

## Helpers de test (`apps/api/test/`)

- `helpers.ts`: `buildTestApp({ setup?, clock?, deps? })`, `getTestDb()`, `resetDb(db)`, `jobsOf(app)`, `readOutbox(app)`, `createTestClock(start)`, `testConfig(url)`, `ensureWorkerDb()`.
- `factories.ts`: `createUser(app, opts)`, `loginAs(app, user)`, `createCampo(app, owner, overrides, rng?)`, `addMember(app, campo, user, role, expiresAt?)`, `inject(app, opts)`, `ensureGeo(app)`, `GEO`, `TEST_PASSWORD`.
- Tests lentos: archivos `*.slow.test.ts` (se excluyen salvo `SLOW=1 pnpm --filter api test`).

## Decisiones de la Ola 0

1. **Node:** local es 22; `.nvmrc` = 24, `engines: ">=22"`. La suite pasó con Node 22.23 y con Node 24.24.
2. **Sin Docker** (daemon caído): Postgres 16 + PostGIS por apt, ver arriba.
3. **`packages/shared` sin `src/index.ts`** (la 0.1 lo lista, la 3b lo prohíbe: manda la 3b). Para que `tsc` tenga entradas se agregó `src/ids.ts` (`UuidSchema`). Zod 3.25 (no 4).
4. **Scaffold web:** `create-next-app` resolvió Next 16.5.1. Se sacaron del `next.config.ts` generado `cacheComponents` y `partialPrefetching` (no pedidos por el plan), se agregó `transpilePackages: ['@campos/shared']`, se borraron los SVG de ejemplo y se reemplazó la página de ejemplo. Nada más de la web en la Ola 0.
5. **Biome 2.6** con `noNonNullAssertion` apagado (los tests usan `!` mucho) y `tailwindDirectives` activado para el CSS.
6. **Migraciones:** `0000_extensions.sql` (custom, escrita a mano: extensiones + `immutable_unaccent`) y `0001_schema.sql` (generada). Los índices que el plan pedía "a mano" (GiST, trigram sobre `immutable_unaccent(name)`, únicos parciales y con `COALESCE`, CHECK de `mm`) se declararon dentro del esquema de Drizzle, así quedan en el snapshot y `drizzle-kit generate` da "No schema changes".
7. **Columnas/tablas extra** (el esquema es el único que genera migraciones; esto evita que la Ola 1 tenga que migrar): tabla `email_tokens` (tokens de verificación/reset de la 2.3), `admin_areas.code` (código externo, p. ej. Georef, con único parcial) y `parent_id` con FK propia, `access_requests.decision_token_expires_at`, `reportes.nota` y `reportes.resolved_at`, `consents` con `accepted_at`. `notifications.type` y `usage_events.type` son `text` (sin enum) para no requerir migraciones al sumar tipos. `sessions.id` es el sha256 hex del token. `usage_events` solo tiene `created_at` (append-only). `campos.area1_id/area2_id` son nullable (UY/PY todavía no tienen áreas).
8. **`CreateCampoInput`:** `area1Id` obligatorio, `area2Id` opcional (hay provincias/CABA sin partido), `contacto` es `{ nombre?, telefono? }` y sale plano como `contactoNombre`/`contactoTelefono`. Bounding boxes de AR/UY/PY en `packages/shared/src/country-bbox.ts`. Errores de dominio de la creación: `email_not_verified` (403), `invalid_country`, `location_out_of_country`, `invalid_area` (400).
9. **`jitter`:** distancia uniforme entre 1005 y 2995 m (5 m de margen para que, medida con la distancia esferoidal de PostGIS, quede siempre en [1000, 3000] m). Usa metros por grado WGS84, no haversine.
10. **CSRF:** un `Origin` ausente se acepta (clientes no-navegador); si viene, debe estar en `ALLOWED_ORIGINS` (default: `WEB_ORIGIN`). Excepción: `PUT /v1/uploads/local/*`.
11. **Puertos:** `Jobs` suma `work(name, handler)` (hace falta para procesar colas; no estaba en la firma del plan). `track` es `app.track(...)` (decorador) porque la firma del plan no recibe `db`. `authorize`/`getActiveRole` aceptan un `now` opcional para usar el reloj inyectado. Storage local: URLs firmadas con HMAC (`verifySignature`), secreto `STORAGE_SIGNING_SECRET`.
12. **`server.ts`/`createDeps`:** hasta la 6.1 los jobs son un fake en memoria que no procesa solo (los emails encolados no se envían); `MAIL_DRIVER=resend` y `STORAGE_DRIVER=r2` tiran un error explícito hasta las tareas 6.1 y 5.6.
13. **Fábricas:** reciben `app` como primer argumento (el plan no lo decía, pero necesitan la DB y el reloj). `loginAs` y `createCampo` se completaron en los commits de `session.ts` y 3.2 porque dependen de ellos. `createUser` hashea con argon2id de costo mínimo (el hash igual empieza con `$argon2id$`).
14. **Test de atomicidad de 3.2:** no se agregó un test que fuerce un fallo a mitad de la transacción (no hay un punto de inyección razonable); la transacción es la única forma de escritura.
15. **Pendiente de verificar:** `docker-compose.yml`, `docker/initdb/02-test-db.sh` y el workflow de CI no se ejecutaron (sin Docker ni GitHub).
16. El commit de `campanaDe` incluye un retoque de lint menor en `modules/campos/service.ts`.

## Agentes en paralelo (Ola 1+)

Todos comparten el mismo Postgres local. Cada agente exporta un `TEST_DB_NS` propio (ej. `export TEST_DB_NS=a3`) antes de correr tests; así no pisa `campos_template` ni `campos_test_*` de otro. Cada agente trabaja en su propio git worktree y rama `task/<id>`, no genera migraciones y no edita `app.ts`.

## Planificador de recorridos

- Web `/recorrido` (botón en el inicio). API (`modules/recorrido`): `GET /v1/me/recorrido/campos?dias=5` (mis campos con acceso vigente, ubicación real y lluvia cargada a mano) y `GET /v1/me/recorrido/datos?ids=a,b&lat=&lng=` (km y minutos por camino entre todos los pares, más lluvia prevista a 3 y 7 días; es GET para que ande en "ver como").
- El orden se calcula en el navegador con `@campos/shared/recorrido` (vecino más cercano + 2-opt sobre los km por camino que manda el servidor). Grupos: acceso que vence en ≤7 días → seco con ≥10 mm previstos en 3 días ("antes de que llueva") → seco → mojado (≥20 mm recientes). Reordenar a mano y link a Google Maps (sin clave).
- Decisión de Tomas (14/12): por ahora las distancias quedan en línea recta (estimadas); el ruteo real está construido pero apagado hasta que haya `ARCGIS_ROUTING_API_KEY`. La landing no promete rutas por camino.
- Ruteo: ArcGIS, matriz origen-destino, SOLO con `ARCGIS_ROUTING_API_KEY` (clave de servidor con privilegios Routing y Origin-Destination Cost Matrix; NO es la clave del mapa del navegador). Cuesta USD 0,05 por 1.000 pares (un recorrido de 12 campos son 169 pares ≈ USD 0,008), cachea cada par 180 días en `ruta_cache` y limita a 20 cálculos por persona por hora. Sin clave, sin créditos o con error, todo vuelve a línea recta × 1,3 marcado "estimado". La respuesta de `solveODCostMatrix` está parseada según la documentación y no se verificó contra el servicio real.
- Pronóstico: MET Norway Locationforecast (CC BY 4.0, uso comercial permitido, sin clave; `FORECAST_PROVIDER=metno|off`, default `metno`). Se pide por celda de 0,1° sobre la ubicación PÚBLICA, caché de 3 h en `pronostico_cache`, User-Agent con el sitio. Cada dato se muestra con su fuente.

## Avisos push

- Guía: `docs/avisos-push.md`. API `modules/push` (`GET /v1/push`, `POST /v1/push/subscribe|unsubscribe`, `PUT /v1/push/preferences`); web: panel "Avisos" arriba de `/notificaciones` (`features/avisos`), handlers `push`/`notificationclick` en `app/sw.ts`.
- `notify()` encola solo el push (job `send_push` en la tabla `jobs`, en la misma transacción) si la persona tiene algún dispositivo. Para avisar SIN campanita (p. ej. recordatorios): `enqueuePush(tx, userId, type, { title, body, url, tag? }, { dedupeKey?, runAt? })` de `modules/push/enqueue`. `type` → grupo de preferencias en `push/catalog.ts` (lo no listado cae en `recordatorios`).
- Se procesa tras responder (`jobs.wake()` en un hook `onSend` de requests de escritura) y en el cron diario. Sin `VAPID_*` no hay envío. Cuentas demo y suspendidas nunca reciben. `modules/push/index.ts` NO existe a propósito: autoload cargaría solo ese archivo e ignoraría `routes.ts`.
- El pronóstico diario (`push/register.ts`) reutiliza `pronosticoPorCampo` (ubicación pública, ≥10 mm a 3 días).

## Informe del campo (PDF/CSV)

- Web `/campos/[id]/informe` (botón "Informe" en la ficha, solo responsable). API `GET /v1/campos/:id/informe?formato=pdf|csv&secciones=lluvias,cultivos,suelo,novedades&campana=actual|anterior|2025/26|&desde=&hasta=` (`modules/informes`).
- Permiso `campo.export` (solo responsable, acceso vigente). Registra `informe_export` en `usage_events` (no en "ver como").
- PDF con `pdf-lib` (Helvetica estándar, sin Chromium: entra en la Function de Vercel); `limpiar()` reemplaza lo que WinAnsi no dibuja. CSV con `toCsv` (BOM, fórmulas neutralizadas); varias secciones en CSV salen en un ZIP "stored" (`zip.ts`, sin dependencias).
- Nunca incluye ubicación exacta, teléfonos ni fotos. Detalle del PDF tope 150 filas (el CSV trae todo, hasta 20.000).

## Bitácora de visitas

- Tabla `visitas` (nota, ubicación + precisión, hasta 6 fotos, `estado` activa/oculta). API `modules/visitas`: `PUT /v1/campos/:id/visitas/:visitaId` (idempotente, UUID del cliente; el autor edita hasta 24 h, el responsable siempre), `GET /v1/campos/:id/visitas` (cursor, `loteId`, `authorId`), `GET /v1/me/visitas`, `DELETE` lógico. Fotos: subida firmada `visita_foto`.
- Permisos: `visita.create` (todos los roles con acceso vigente) y `visita.read_all` (responsable y editor). El muestreador (lector) solo ve las suyas; la ubicación exacta nunca sale de ahí. Notificación `visita_nueva` al responsable.
- Web: `/campos/[id]/visitas/nueva` (captura), `/campos/[id]/visitas` (bitácora con filtros y mapa) y `/visitas` (mis visitas). Cola offline `visitasPendientes` (Dexie v25, `lib/offline/visitas.ts`): sube foto por foto guardando cada `key` y recién después hace el PUT; el envío automático (`flushTodo`) incluye lluvias y visitas.
- Seed: 2 visitas del muestreador a El Ombú.

## Calendario de labores

- Tabla `labores` (por lote y campaña; `tipo`/`estado` son `text` validados con Zod, `detalle` jsonb por tipo). Zod en `@campos/shared/labores`. API `modules/labores`: `PUT /v1/campos/:id/labores/:laborId` (idempotente, UUID del cliente), `GET /v1/campos/:id/labores?campana=&loteId=`, `DELETE`. Sin acciones nuevas en `authorize()`: escribe `campo.write_data` (responsable y editor), lee `campo.read_full` (también el lector). Nunca entra en la vista pública.
- Web: pestaña "Labores" de la ficha completa (`features/labores`: lista, calendario mensual, formulario multi-lote). Cola offline `laboresPendientes` + caché `laboresCache` (Dexie v26, `lib/offline/labores.ts`); `flushTodo` la incluye.
- Aviso del día antes: `runLaboresAvisos` (`modules/labores/avisos.ts`, se agenda en `registerPush`, corre en el cron diario) manda `labor_manana` por `notify()` a responsable y editores; no depende de VAPID.
- Seed: 3 labores en El Ombú (siembra hecha, aplicación para mañana, cosecha planificada).

## Modo demo ("ver como")

- Guía: `docs/modo-demo.md`. Pantalla `/demo`, API `GET /v1/demo`, `POST /v1/demo/{enter,exit,reset}` (`modules/demo`).
- Gate: `DEMO_MODE=on` **y** email en `DEMO_ALLOWED_EMAILS` **y** (con `DEMO_ACCESS_KEY`) la cookie `demo_unlock` = HMAC(clave, userId) que da `POST /v1/demo/unlock`; sin clave, email verificado. Fuera de la lista: 404; en la lista sin desbloquear: 403 `demo_locked`. Default `off`.
- Cuentas demo: `responsable@demo.tranquera.invalid` y `muestreador@demo.tranquera.invalid` (sin login por contraseña, dominio reservado para registro). Se crean solas en la primera entrada.
- Sandbox (`modules/demo/scope.ts`): un campo es demo si lo creó una cuenta demo. Usuarios reales no ven campos demo (búsqueda, duplicados, ficha, solicitudes) y viceversa; invitaciones no cruzan; `track` no registra nada demo; los emails a `*.invalid` se descartan. Rutas nuevas que muestren campos a no-miembros deben usar `sameSandboxSql`/`assertSameSandbox`.
- Cookie `sid_demo_origin` guarda la sesión real mientras se navega como demo; sesiones demo de 12 h. Cada entrada/salida/reinicio queda en `usage_events` (`demo_*`) a nombre de la cuenta real y en el log (`demo.*`).

## Modo super admin

- Guía: `docs/super-admin.md`. Web `/admin/*` (tablero, usuarios, campos, moderación, auditoría, sistema); API `/v1/superadmin/*` (`modules/superadmin`). `/admin/reportes` sigue siendo de los moderadores (`is_admin`).
- Gate (`modules/superadmin/gate.ts`): `SUPERADMIN_MODE=on` **y** email en `SUPERADMIN_EMAILS` **y** cookie `sa_unlock` = HMAC(`SUPERADMIN_ACCESS_KEY`, userId) de `POST /v1/superadmin/unlock` (30 días); sin clave, email verificado, y en producción sin clave el modo está apagado. Fuera de la lista: 404; en la lista sin clave: 403 `superadmin_locked`. `requireSuperAdmin(req)`; `requireAdmin` también acepta al super admin.
- Toda acción sensible pasa por `audit(app, req, actorId, {...})` (tabla `admin_audit`). Teléfonos enmascarados con `maskPhone`; revelar es un POST auditado.
- "Ver como": sesión con `sessions.impersonated_by` (1 h), cookie `sid_sa_origin` con la sesión real. El hook de sesión rechaza toda escritura (403 `read_only`) salvo `/v1/superadmin/impersonate/exit` y logout; `/v1/me` devuelve `readOnly`. Las rutas GET que llaman a `app.track` deben saltearlo si `req.impersonatedBy`.
- Suspensión: `users.suspended_at` (sin sesión válida, login 403 `account_suspended`). Ocultar por moderación: `campos.moderated_hidden_at` + `hidden` (el responsable no puede mostrarlo).
- Interruptores en `feature_flags` (`modules/superadmin/flags.ts`: `registro_abierto`, `solicitudes_abiertas`). Errores 5xx en `app_errors` (desde `http/errors.ts`). Última corrida del cron diario en `cron_runs` (`modules/cron/record.ts`). Visitas anónimas de la landing: `POST /v1/usage/visita` (evento `visita`).

## Deploy en Vercel (API)

- La API corre como Vercel Function (`apps/api/api/index.mjs` → bundle de `src/vercel.ts` armado por `scripts/build-vercel.mjs`). Detalles y variables: `apps/api/DEPLOY-VERCEL.md`.
- Sin pg-boss: cola en la tabla `jobs`. En Vercel se procesa tras la respuesta (`waitUntil`); los reintentos los drena `GET /v1/cron/daily` (Vercel Cron, plan Hobby: una vez por día, `CRON_SECRET`). En `server.ts` (dev y stack local) un intervalo de 30 s y el diario a las 11 UTC.
- Email: el MVP en producción va con `MAIL_DRIVER=off` (no manda nada; `GET /v1/config` → `emailEnabled: false`; sin verificación obligatoria, invitaciones por link copiable, recuperar contraseña desactivado). Resend queda para después.
- Rate limits en la tabla `rate_limits` (compartidos entre instancias). `TRUST_PROXY` para que `req.ip` salga de `X-Forwarded-For`.
- Migraciones en el deploy: `vercel-build` corre `db:deploy` (`src/db/prestart.ts`, usa `DATABASE_URL_UNPOOLED` si existe).

## Versionado y releases (semantic-release)

- La versión la calcula **semantic-release** sola al llegar commits a `main` (`.github/workflows/release.yml`, `.releaserc.json`): crea el tag `vX.Y.Z`, el release en GitHub, actualiza `CHANGELOG.md` y las versiones de los `package.json` (`scripts/set-version.mjs`) con un commit `chore(release): X.Y.Z`. Nadie edita versiones ni el CHANGELOG a mano.
- La app está en **BETA** (0.x): `feat` sube el minor (0.1.0 → 0.2.0), `fix`/`perf`/`refactor`/`revert` suben el patch, y un cambio incompatible (`feat!:` o `BREAKING CHANGE:` en el cuerpo) también sube solo el minor mientras sea beta. `docs`, `chore`, `test`, `ci`, `style` no publican versión. El salto a 1.0.0 es una decisión de Tomas (cambiar la regla `breaking` en `.releaserc.json`).
- **Todos los hilos usan Conventional Commits en inglés con scope** (`feat(recorrido): ...`, `fix(web): ...`). Con squash merge, el título del PR es el commit: debe tener ese formato, porque de él sale la versión.
- La versión se ve en el pie de la landing y de la app como "Tranquera v0.x.x BETA" (`NEXT_PUBLIC_APP_VERSION`, que `next.config.ts` lee de `apps/web/package.json`). La etiqueta BETA (`components/brand/beta-badge.tsx`) y el aviso de "puede tener errores" van en la landing y en la app; al sacar la beta se quitan.
- Vercel: el web despliega producción **solo** en commits `chore(release)` (`apps/web/vercel.json`, `ignoreCommand`), así hay un deploy por release y con la versión correcta. Un merge a `main` sin cambios que publiquen versión (docs, chore, ci, test, style) no despliega el web. La API despliega en cada merge y salta el commit de release. Los previews de PR no se tocan.

## Comparar campañas

- Pestaña "Comparar" de la ficha completa (`apps/web/src/features/comparar`) y API `GET /v1/campos/:id/comparar?campanas=2025/26,2024/25` (`modules/comparar`, requiere `campo.read_full`). Hasta 4 campañas; default: la actual y las dos anteriores.
- La lluvia se compara por CAMPO (pluviómetro manda, si no la estimación NASA POWER, marcada como estimada); los cultivos y rindes, por LOTE, con los mm entre siembra y cosecha. El "promedio" usa solo estimación satelital de campañas completas y aparece con ≥3.
- Sin versión pública: los visitantes (`datos_publicos`) no la ven.
- Además de lluvia/cultivos, la respuesta trae `actividad[]` por campaña (`modules/comparar/actividad.ts`): labores hechas por tipo y planificadas, visitas (el lector solo cuenta las suyas), novedades, análisis de suelo, superficie con cultivo y rinde ponderado por hectáreas.
- Vista "Lotes" de la pestaña: `GET /v1/campos/:id/comparar/lotes?ids=a,b&campana=` (hasta 4 lotes; ficha, cultivo y rinde, rotación, último análisis de suelo y el anterior, actividad). Solo lee `analisis_suelo`, no toca el módulo `suelo`.
- Pantalla `/comparar` (botón "Comparar campos" en el inicio): `GET /v1/me/comparar-campos?ids=&campana=` (hasta 4 campos míos con acceso vigente; lluvia de la campaña por campo, superficie y actividad). Campo ajeno → 403.

## Directorio de profesionales

- Tabla `perfiles_profesionales` (perfil opcional, `visible` nace en false). API `modules/profesionales`: `GET|PUT /v1/me/perfil-profesional`, `GET /v1/profesionales` (q, tipo, area1Id, area2Id, cursor) y `/:userId`, `POST /v1/profesionales/:userId/invitar` (campo propio, rol lector/editor, usa `inviteMember`: da acceso y avisa), `PATCH /v1/superadmin/profesionales/:userId` (ocultar por moderación, auditado).
- Solo con sesión. Nunca expone email, teléfono ni nombres/ubicación de campos: solo `camposVisitados` (accesos no responsable, sin campos demo) y nombres de partidos. Demo y real no se mezclan; los suspendidos y uno mismo no salen.
- Web: `/profesionales` (directorio con filtros e "Invitar a mi campo") y `/perfil-profesional` (`features/profesionales`). Opiniones sobre profesionales: segunda etapa, no hecho.

## Lluvia estimada (estaciones INTA + CHIRPS)

- Backtest 23/11–15/12/2026 contra 14 estaciones INTA de Buenos Aires (leave-one-out, MAE mm/día): IDW 3 estaciones 1,8; estación más cercana 2,2; CHIRPS 3,0 (sesgo +24%); NASA POWER 3,0 (sesgo −27%, no detecta lluvias fuertes). Por eso NASA POWER queda SOLO para temperatura, humedad y la lluvia histórica (antes de que la zona tenga datos nuevos).
- `modules/lluvia-estimada`: `inta.ts` (SIGA: endpoint no documentado `siga.inta.gob.ar/u2ce3SGNgPEC3pfY.php?param_type=estacion|datodiario`, último mes de toda la red, sin clave), `estimar.ts` (puro: filtro de estaciones rotas o muertas + promedio ponderado 1/d² de las 3 más cercanas a ≤40 km de la ubicación PÚBLICA, sin las que estén a más de 2× la distancia de la más cercana +10 km; 23/12: bajado de 100 km porque la lluvia es muy local y la red INTA es rala, p. ej. Suipacha tiene la estación más cercana a 89 km → ahí va CHIRPS y los días recientes quedan sin dato), `chirps.ts` (lee un píxel del GeoTIFF diario con pedidos Range y LZW propio; ~1 semana de demora), `service.ts` y `cron.ts` (job `lluvia_estimada_sync` + cron diario).
- Tablas: `estaciones_lluvia`, `estaciones_lluvia_diario`, `chirps_celdas` (solo se registran donde no hay estación a ≤40 km), `chirps_diario`. La primera consulta de clima encola la sincronización si los datos tienen más de 1 día de atraso.
- `clima/service.ts`: `estimadaMm` = estimación nueva; antes de `cubreDesde` cae a NASA POWER; después, día sin estimación = sin dato. Las respuestas de clima traen `lluvia` (origen, cantidad de estaciones, distancia mín/máx).
- `/lluvias/zonas`: el fondo "estimada" son celdas alrededor de las estaciones INTA válidas.
- PENDIENTE: confirmar con INTA los términos de uso de SIGA antes de monetizar (publicidad/suscripciones). Estaciones con 0 mm todo el mes (Balcarce) y Miramar (753 mm/mes) se filtran por reglas, no a mano.

## Índice verde (NDVI) por lote

- Sección "Índice verde" en la ficha del lote (`apps/web/src/features/lote/ndvi.tsx`); API `GET /v1/lotes/:id/ndvi` (`modules/ndvi`, permiso `campo.read_full`, nunca en la vista pública). Tablas `lote_ndvi` (un valor por día de imagen; `ndvi` null si estaba tapado, para no reprocesar) y `lote_ndvi_estado` (última búsqueda y hash del contorno: si cambia el polígono se descarta la serie).
- Fuente: Sentinel-2 L2A (Copernicus, abierto, sin clave ni costo) buscado en el catálogo STAC de Earth Search (`earth-search.aws.element84.com`) y leído de los COG públicos en S3 por rangos HTTP con `geotiff`: solo baja los bloques del lote. `NDVI_PROVIDER=earthsearch|off` (default `earthsearch`).
- Cálculo (`calc.ts`, puro): píxeles de 10 m con centro dentro del polígono (proyectado a UTM con `utm.ts`), limpios según la capa SCL (4 vegetación, 5 suelo); promedio de (NIR-rojo)/(NIR+rojo) con el corrimiento de 1000 de las escenas posteriores al 25/01/2022. Con menos de 50 % del lote limpio, el día queda sin valor.
- El pedido encola el job `ndvi_sync` si pasaron 2 días (10 escenas por corrida, sigue en otro job); la web vuelve a preguntar mientras `actualizando`. Requiere lote con contorno dibujado (sin polígono: aviso). Probado contra el servicio real el 26/12/2026 (Pergamino, NDVI ≈ 0,49 en diciembre).
- Node no usa el proxy del sandbox por defecto: para probar a mano en esta máquina, `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=~/.ccr/ca-bundle.crt`.
