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
- Tests: una base por worker de Vitest, clonada de `campos_template`.
- Commits: Conventional Commits en inglés con scope, un commit por tarea.

## Local run & QA

- Arranque: `docker compose up -d db && pnpm db:migrate && pnpm db:seed && pnpm dev`
- Puertos: API `3001`, web `3000`, DB `5432`.
- Seed: `pnpm db:seed` crea 3 usuarios de prueba (responsable, muestreador y admin; credenciales en `apps/api/src/db/seed.ts`) y 5 campos en Buenos Aires con lluvias y análisis. (El seed llega en la tarea 7.3; hoy `db:seed` es un placeholder.)
- Servicios sandbox: mailer en modo `console` (los emails se escriben en `apps/api/.mail-outbox/`); storage en modo `local` (`apps/api/.uploads/`).
- No ejecutar: envío real de emails (`MAIL_DRIVER=resend`), subidas a R2 real, comandos contra la `DATABASE_URL` de producción, `pnpm db:reset` fuera de local.

## Cómo correr los tests

```
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter api test            # solo la API
pnpm --filter api test authorize  # un archivo
```

Variables: `DATABASE_URL` (desarrollo) y `DATABASE_URL_TEST` (tests; por defecto `postgres://campos:campos@localhost:5432/campos_test`). Los tests necesitan un usuario con permiso `CREATEDB` (crean `campos_template` y `campos_test_<worker>`).

## Decisiones de la Ola 0

(Se completa al final de la Ola 0.)
