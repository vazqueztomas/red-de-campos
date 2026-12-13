# Red de Campos — Documento de diseño (MVP)

Fecha: 2026-12-13 · Estado: aprobado en sesión de diseño

## 1. Qué es

Una "red social" de campos agrícolas. El **responsable del campo** (dueño o arrendatario) crea el perfil de su campo y carga datos manuales: lluvias, lotes, cultivos, análisis de suelo, novedades. Los **profesionales que trabajan en el campo** (muestreadores de suelo, agrónomos, contratistas) buscan el campo por nombre o ubicación, piden acceso y, una vez aprobados, consultan toda la información, incluso sin señal.

## 2. Decisiones tomadas

| # | Tema | Decisión |
|---|------|----------|
| 1 | Visibilidad | Búsqueda abierta; los datos se ven **solo con permiso** del responsable (solicitud aprobada o invitación). |
| 2 | Granularidad | **Lotes siempre por detrás.** Todo campo nace con un "Lote único" (`is_default`). La UI ofrece *modo simple* (oculta lotes) o *modo lotes*. Las lluvias son siempre del campo (o de un pluviómetro). |
| 3 | Roles | **Por campo:** `responsable`, `editor`, `lector`. La "actividad" del usuario (productor, muestreador, agrónomo, contratista) es descriptiva, no da permisos. |
| 4 | Datos MVP | Campo, lluvias (+ acumulados), lotes, cultivo por campaña, análisis de suelo (+ PDF), novedades con foto. |
| 5 | Plataforma | **PWA** (instalable, caché offline de campos abiertos, carga de lluvias offline). |
| 6 | Backend | **Propio**: Node.js + Fastify + TypeScript, PostgreSQL + PostGIS. |
| 7 | Vencimiento de accesos | Opcional. Por defecto: lector 30 días, editor sin vencimiento. |
| 8 | Ficha pública | Nombre, localidad, nivel 1/2 (provincia/partido), **ubicación aproximada (~5 km)**, superficie en rangos, nombre del responsable si lo permite. Interruptor "oculto en búsqueda". |
| 9 | Duplicados / falsos | Verificación liviana: aviso de campos con nombre parecido a < 2 km al crear + reportes a un panel admin. |
| 10 | Avisos | En la app + email con aprobación en un clic (incluye aviso "tu acceso vence en 3 días"). |
| 11 | País | Argentina, con el modelo listo para sumar Uruguay y Paraguay (ubicación genérica, i18n, inicio de campaña configurable por país). |
| 12 | Negocio | Gratis en el MVP. Hipótesis: cobrar al profesional. Se registran métricas de uso y el consentimiento para datos agregados anónimos desde el día 1. |

## 3. Arquitectura

```
┌────────────────────────┐        HTTPS/JSON        ┌──────────────────────────┐
│ apps/web  (Next.js PWA)│ ───────────────────────▶ │ apps/api (Fastify + TS)  │
│ - Service worker       │   cookie de sesión       │ - Módulos por dominio    │
│ - IndexedDB (Dexie)    │ ◀─────────────────────── │ - Permisos centralizados │
│ - Outbox offline       │                          │ - Jobs (pg-boss)         │
└────────────────────────┘                          └──────┬─────────┬─────────┘
            ▲                                              │         │
            │  packages/shared (Zod: esquemas, tipos)      │         │
            └──────────────────────────────────────────────┘         │
                                                   ┌───────▼───┐ ┌───▼─────────┐
                                                   │ Postgres  │ │ Cloudflare  │
                                                   │ + PostGIS │ │ R2 (fotos,  │
                                                   │ + pg_trgm │ │ PDFs)       │
                                                   └───────────┘ └─────────────┘
                                                   Email: Resend (detrás de un módulo `mailer`)
```

- **Monorepo pnpm**: `apps/api`, `apps/web`, `packages/shared`.
- **Contrato compartido**: los esquemas Zod de `packages/shared` validan en la API y tipan el frontend.
- **Permisos**: una única función `authorize(userId, campoId, action)` en la API. Ninguna ruta lee datos de un campo sin pasar por ella.
- **Jobs**: `pg-boss` (cola sobre Postgres, sin Redis) para enviar emails y para el aviso diario de vencimientos.
- **Archivos**: módulo `storage` con la interfaz `putObject / getSignedUrl / deleteObject`. Implementación R2 (S3 API) y una implementación local en disco para desarrollo y tests.
- **Mailer**: interfaz `send(template, to, data)`. Implementación Resend y una implementación "consola/archivo" para desarrollo y tests.
- **Región**: São Paulo (DB y API).

### Convención de nombres

Las entidades del dominio van en español (`campos`, `lotes`, `lluvias`, `analisis_suelo`, `novedades`), porque son términos sin ambigüedad para el negocio. Lo técnico va en inglés (`users`, `sessions`, `notifications`, `usage_events`).

## 4. Modelo de datos

Todas las tablas tienen `id uuid` (generado en el cliente cuando aplica, para la idempotencia offline), `created_at` y `updated_at`.

### Identidad
- `users`: email (único, minúsculas), password_hash (argon2id), nombre, telefono, actividad (`productor|muestreador|agronomo|contratista|otro`), empresa, is_admin, email_verified_at.
- `sessions`: id (token aleatorio, se guarda su hash), user_id, expires_at, user_agent.
- `consents`: user_id, terms_version, aggregate_data_ok (bool), accepted_at.

### Geografía (preparada para varios países)
- `countries`: code (`AR`, `UY`, `PY`), name, campaign_start_month (AR = 7).
- `admin_areas`: id, country_code, level (1 = provincia/departamento, 2 = partido/departamento/distrito), parent_id, name.

### Campo
- `campos`: name, country_code, area1_id, area2_id, localidad,
  `location geography(Point,4326)` (**privada**),
  `location_public geography(Point,4326)` (**pública**: el punto real desplazado al azar entre 1 y 3 km, **fijo** desde la creación para que no se pueda triangular con consultas repetidas),
  superficie_ha, foto_key, como_llegar (texto), contacto_nombre, contacto_telefono,
  show_responsable_name (bool), hidden (bool), modo_lotes (bool), created_by.
  Índices: GiST en ambas ubicaciones, GIN `pg_trgm` en `name`.
- `campo_members`: (campo_id, user_id) PK, role (`responsable|editor|lector`), expires_at (null = sin vencimiento), granted_by.
  **Regla:** un acceso está vigente si `expires_at IS NULL OR expires_at > now()`. No hace falta un job para cortarlo.
- `access_requests`: campo_id, user_id, message, status (`pending|approved|rejected|cancelled`), decided_by, decided_at, decision_token_hash (para aprobar desde el email; un solo uso, vence a los 7 días).
- `invitations`: campo_id, email, role, expires_at_access, token_hash, accepted_at.

### Lluvias
- `pluviometros`: campo_id, name, location (opcional).
- `lluvias`: campo_id, pluviometro_id (nullable), fecha (date), mm (numeric(5,1), entre 0 y 500), nota, created_by.
  Único: (campo_id, coalesce(pluviometro_id, nil), fecha).
- `lluvia_acumulados`: campo_id, pluviometro_id (nullable), periodo_tipo (`mes|campana|anio`), periodo (`2026-03`, `2025/26`, `2026`), mm_total, dias_con_lluvia.
  Se recalcula **en la misma transacción** que el insert, update o delete de la lluvia, solo para los tres períodos afectados.

### Lotes y agronomía
- `lotes`: campo_id, name, superficie_ha, `geom geography(Polygon)` nullable, `punto geography(Point)` nullable, tipo_suelo, serie_suelo, aptitud (`agricola|ganadero|mixto`), is_default (bool, uno por campo).
- `cultivos_campana`: lote_id, campana (`2025/26`), cultivo, fecha_siembra, fecha_cosecha, rinde_kg_ha (nullable).
- `analisis_suelo`: campo_id, lote_id, fecha, profundidad_desde_cm, profundidad_hasta_cm, laboratorio, ph, mo_pct, p_ppm, n_nitratos_ppm, otros (jsonb: clave → {valor, unidad}), pdf_key.
- `novedades`: campo_id, lote_id (nullable), author_id, fecha, texto, foto_keys (text[]).

### Moderación, avisos y métricas
- `reportes`: campo_id, reporter_id, tipo (`es_mio|falso|duplicado|otro`), detalle, status (`abierto|resuelto|descartado`), resolved_by.
- `notifications`: user_id, type, payload (jsonb), read_at.
- `usage_events`: user_id, campo_id, type (`ficha_vista|busqueda|acceso_solicitado|lluvia_cargada|...`), created_at. Solo inserciones (append-only).

### Ficha pública: qué se expone
Se arma en un **serializador dedicado** (`toPublicCampo`) que solo puede leer columnas públicas. Nunca expone `location`, `superficie_ha` exacta, `como_llegar`, contactos ni lotes.
- La distancia se calcula contra `location_public` y se redondea a 5 km ("a ~25 km").
- La superficie se informa en rangos: `<100`, `100–500`, `500–1000`, `1000–5000` y `>5000` ha.

## 5. Permisos

| Acción | responsable | editor | lector | sin acceso |
|---|:-:|:-:|:-:|:-:|
| Ver ficha pública / buscar | ✓ | ✓ | ✓ | ✓ (si no está oculto) |
| Ver ficha completa | ✓ | ✓ | ✓ | ✗ |
| Cargar o editar lluvias, lotes, análisis, novedades | ✓ | ✓ | ✗ | ✗ |
| Crear novedad | ✓ | ✓ | ✓ | ✗ |
| Editar datos del campo, modo, oculto | ✓ | ✗ | ✗ | ✗ |
| Aprobar solicitudes, invitar, revocar, cambiar roles | ✓ | ✗ | ✗ | ✗ |
| Borrar el campo | ✓ | ✗ | ✗ | ✗ |

- Siempre queda al menos un `responsable`: el último no puede irse ni bajarse de rol.
- El lector puede crear novedades, porque el muestreador reporta lo que ve en el lote ("el camino está cortado"). Solo puede editar o borrar las suyas.
- Un acceso vencido equivale a "sin acceso".

## 6. Flujos clave

1. **Crear campo:** el usuario marca el punto en el mapa y carga nombre y localidad. La API busca campos con `similarity(name) > 0.4` a menos de 2 km. Si hay coincidencias, el frontend muestra "¿Es alguno de estos?" (con opción de reportar "es mío"). Al confirmar se crean el campo, el lote default, el membership `responsable` y `location_public`.
2. **Pedir acceso:** el profesional busca y abre la ficha pública, toca "Solicitar acceso" y escribe un mensaje. Se crea `access_request`, la notificación in-app y el email al responsable con los links Aprobar (30 días) / Aprobar sin vencimiento / Rechazar.
3. **Aprobar desde el email:** `GET /access-requests/decide?token=…` muestra una pantalla de confirmación (no se decide con un GET), y el `POST` aplica la decisión. Se crea `campo_member` con `expires_at` y se notifica al solicitante por app + email.
4. **Invitar:** el responsable ingresa email + rol + vencimiento. Si el email ya tiene cuenta, se le da acceso directo y se notifica. Si no, se envía una invitación con token, que se acepta al registrarse.
5. **Aviso de vencimiento:** un job diario (08:00 ART) busca los accesos que vencen en 3 días y manda email + notificación ("Pedí una extensión").
6. **Offline:** al abrir la ficha completa, la PWA la guarda en IndexedDB. Sin señal, se muestra desde ahí con "Datos al dd/mm hh:mm". Las lluvias cargadas offline van a una *outbox* con UUID generado en el cliente y se envían al volver la señal. La API es idempotente por `id`.

## 7. API (resumen)

Prefijo `/v1`. JSON. Sesión por cookie `sid` (httpOnly, Secure, SameSite=Lax). CSRF: se exige el header `X-Requested-With` en las mutaciones, con el origin controlado.

- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /me`, `PATCH /me`, `POST /auth/verify-email`, `POST /auth/forgot-password`, `POST /auth/reset-password`.
- **Geografía:** `GET /countries`, `GET /admin-areas?country=AR&level=1&parent=…`.
- **Búsqueda:** `GET /campos/search?q=&lat=&lng=&radius_km=&area1=&area2=&page=`, que devuelve fichas públicas.
- **Campos:** `POST /campos/check-duplicates`, `POST /campos`, `GET /campos/:id` (completa si tiene acceso; si no, pública + `access: none|pending`), `PATCH /campos/:id`, `DELETE /campos/:id`, `GET /me/campos`.
- **Accesos:** `POST /campos/:id/access-requests`, `GET /campos/:id/access-requests`, `POST /access-requests/:id/decision`, `POST /access-requests/decide-by-token`, `GET /campos/:id/members`, `PATCH /campos/:id/members/:userId`, `DELETE /campos/:id/members/:userId`, `POST /campos/:id/invitations`, `POST /invitations/accept`.
- **Lluvias:** `GET /campos/:id/lluvias?desde=&hasta=&pluviometro=`, `PUT /campos/:id/lluvias/:lluviaId` (upsert idempotente), `DELETE …/:lluviaId`, `GET /campos/:id/lluvias/acumulados?campana=`, CRUD `/campos/:id/pluviometros`.
- **Lotes:** CRUD `/campos/:id/lotes`, CRUD `/lotes/:id/cultivos`.
- **Suelo:** CRUD `/campos/:id/analisis-suelo`, `POST /uploads/sign` (URL firmada para subir PDF o foto a R2).
- **Novedades:** `GET/POST /campos/:id/novedades`, `PATCH/DELETE /novedades/:id`.
- **Ficha completa (lectura rápida):** `GET /campos/:id/ficha`, que devuelve en **una sola respuesta** el campo, los lotes con su cultivo actual, las últimas 60 lluvias, los acumulados, el último análisis por lote y las últimas 20 novedades. Es la que cachea la PWA.
- **Avisos:** `GET /notifications`, `POST /notifications/read`.
- **Reportes:** `POST /campos/:id/reportes`. Admin: `GET /admin/reportes`, `PATCH /admin/reportes/:id`.

Cada respuesta de error tiene la forma `{ error: { code, message } }`. Paginación por cursor en listados largos.

## 8. Pantallas (PWA)

1. Login / Registro (con aceptación de términos y casilla de datos agregados) / Recuperar contraseña.
2. **Inicio:** "Mis campos" (como responsable o editor) y "Campos con acceso" (con fecha de vencimiento), más el buscador.
3. **Búsqueda:** texto + "cerca de mí" + filtros de provincia y partido. Resultados en lista y en mapa (círculos aproximados).
4. **Ficha pública:** datos públicos + botón "Solicitar acceso" o el estado "Solicitud pendiente".
5. **Ficha completa:** pestañas Resumen · Lluvias · Lotes · Suelo · Novedades. Banner "offline · datos al …".
6. Carga de lluvia: formulario de un paso (fecha = hoy, mm, pluviómetro). Funciona offline.
7. Crear / editar campo: mapa con punto, aviso de duplicados, modo simple o modo lotes, oculto en búsqueda.
8. Lote: mapa para dibujar el contorno o marcar el punto, cultivos por campaña.
9. Análisis de suelo: formulario + PDF.
10. **Accesos del campo:** solicitudes pendientes, miembros con su rol y vencimiento, invitar.
11. Notificaciones.
12. Admin: reportes.

## 9. Rendimiento

- Búsqueda: `ST_DWithin` sobre `location_public` (GiST) + `pg_trgm` (`%` y orden por `similarity`). Objetivo: p95 < 150 ms con 50k campos.
- Ficha completa: una consulta por bloque, en paralelo, dentro de la API. Objetivo: p95 < 200 ms.
- Acumulados precalculados: la lectura no suma filas.
- La PWA muestra al instante desde IndexedDB y revalida en segundo plano (stale-while-revalidate).

## 10. Seguridad y privacidad

- `location` exacta solo sale en la ficha completa. Hay tests que verifican que ningún endpoint público la devuelve.
- Rate limit en login, registro, búsqueda y solicitudes de acceso (`@fastify/rate-limit`).
- Tokens de email: se guarda solo su hash (SHA-256), son de un solo uso y tienen vencimiento.
- URLs firmadas de R2 con vencimiento de 10 minutos. Las claves de los objetos llevan prefijo por campo y se chequea el permiso antes de firmar.
- Versión de términos guardada por usuario.

## 11. Testing

- **API:** Vitest + Postgres/PostGIS real (Docker) con una base de test que se recrea por suite. Tests de integración por endpoint usando `app.inject` de Fastify.
- **Matriz de permisos:** un test por celda de la tabla de la sección 5.
- **Web:** Vitest + Testing Library para componentes; Playwright para los flujos 1–3 y el modo offline (`context.setOffline(true)`).

## 12. Fuera del MVP

Ver [TODO.md](../../TODO.md).
