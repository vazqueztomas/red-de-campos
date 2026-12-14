# Modo super admin

Área privada en **`/admin`** para ver todo Tranquera: estadísticas de registros y uso, cuentas,
campos, moderación, auditoría y salud del sistema. Es solo para quien esté en la lista de la API.

## Cómo se entra

1. Entrá a Tranquera con **tu cuenta de siempre**.
2. Abrí **`/admin`** (producción: `https://tranquera-app.vercel.app/admin`). No hay link en el menú:
   guardala en favoritos.
3. La primera vez te pide la **clave del super admin** (`SUPERADMIN_ACCESS_KEY`). Queda recordada en
   ese navegador por 30 días. 5 intentos por hora; un intento fallido queda en la auditoría.

Para cualquier otra persona (usuarios comunes, responsables de campos, moderadores con `is_admin`)
`/admin` dice "Esta página no existe" y la API responde 404, aunque sepan la clave.

## Qué hay

| Sección | Qué muestra o permite |
| --- | --- |
| **Tablero** | Totales del día (cuentas, campos, lluvias, accesos vigentes, solicitudes pendientes, reportes abiertos, suspendidas, campos ocultos). Gráficos por día, semana o mes de: registros, personas activas, campos creados, lluvias, solicitudes de acceso y aprobadas, invitaciones enviadas y aceptadas, archivos subidos y errores del servidor. Embudo visita → registro → primer campo → primera lluvia. Tabla con los números y exportación a CSV. |
| **Usuarios** | Búsqueda por nombre o email. Ficha con campos, solicitudes y actividad reciente. **Ver como** (solo lectura, 1 hora), **suspender** (con motivo; cierra sus sesiones y no puede entrar) y **reactivar**. |
| **Campos** | Búsqueda por nombre o localidad, incluidos ocultos y borrados. **Ocultar** por moderación (sale de la búsqueda y de la ficha pública; el responsable no lo puede volver a mostrar) y **volver a mostrar**. |
| **Moderación** | Los reportes de campos (mismo flujo que `/admin/reportes`), con auditoría. |
| **Auditoría** | Todo lo que hizo el super admin: quién, qué, sobre qué, cuándo y desde qué IP. |
| **Sistema** | Salud de la API, base, archivos y email; última corrida del cron diario (aviso de vencimientos); cola de trabajos; errores 5xx recientes; último deploy (commit de Vercel). Interruptores: **registro de cuentas nuevas** y **solicitudes de acceso**. Reinicio de los datos demo. |

Notas sobre las métricas: las cuentas y campos demo no cuentan. "Personas activas" son personas
distintas que iniciaron sesión o usaron la app. Las visitas son las de la portada pública sin sesión
(una por pestaña, sin datos personales); empiezan a contarse desde este cambio. "Archivos subidos"
cuenta las subidas firmadas (fotos y PDFs). Los errores se guardan desde este cambio.

## Privacidad

- Nunca se muestran contraseñas, tokens ni sesiones.
- Los teléfonos salen enmascarados (`•••• 1234`). **Mostrar** revela uno y queda auditado (se registra
  que se mostró, no el número).
- Los CSV no incluyen teléfonos. Cada descarga queda auditada.
- **Ver como** abre una sesión de la otra persona que **no puede cambiar nada** (la API rechaza
  cualquier escritura) y dura 1 hora. Lo que se mira así no cuenta en sus métricas. Arriba aparece
  una franja "Estás viendo Tranquera como …" con **Volver a mi cuenta**. Inicio y fin quedan auditados.
- Ver la ficha de una cuenta, suspender, ocultar, resolver reportes, cambiar interruptores y reiniciar
  la demo también quedan auditados (tabla `admin_audit` y log `superadmin.*` en Vercel).

## Configuración

| Dónde | Variables |
| --- | --- |
| Vercel, proyecto `tranquera-api` (Production) | `SUPERADMIN_MODE=on`, `SUPERADMIN_EMAILS=<tu email de registro>`, `SUPERADMIN_ACCESS_KEY=<clave larga, 24+ caracteres, tipo Sensitive>` |
| `pnpm dev` (`.env`) | `.env.example` trae `SUPERADMIN_MODE=on` y `SUPERADMIN_EMAILS=admin@campos.test`; sin clave alcanza con el email verificado (solo fuera de producción) |
| `pnpm stack:up` | habilitado para `admin@campos.test` (contraseña `campos-dev-2026`) con la clave `clave-super-admin-local` |

- En producción **la clave es obligatoria**: sin `SUPERADMIN_ACCESS_KEY` el modo queda apagado.
- Cambiar la clave invalida todos los navegadores desbloqueados.
- Para apagarlo: `SUPERADMIN_MODE=off` (o borrar la variable) y volver a desplegar la API.
- El commit y el mensaje del último deploy salen de las variables de sistema de Vercel
  (`VERCEL_GIT_*`), que Vercel expone solas si "Automatically expose System Environment Variables"
  está activo en el proyecto (lo está por defecto).

## Opiniones

- Web `/admin/opiniones`: lista con promedio, distribución por puntaje, filtros (leída/sin leer, tipo, puntaje) y botón para marcar como leída. API `GET /v1/superadmin/opiniones`, `PATCH /v1/superadmin/opiniones/:id` (auditado).
- Envío público: `POST /v1/opiniones` (con o sin sesión; 5 por hora por persona o IP; campo trampa `sitio`; idempotente por `clientId`; las cuentas demo no guardan). Tabla `opiniones`.
