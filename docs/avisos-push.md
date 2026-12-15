# Avisos push

Avisos en el celular (Web Push, VAPID) además de la campanita. Opt-in por dispositivo, con interruptores por grupo.

## Qué se avisa

| Grupo (`push_preferences`) | Tipos | Cuándo |
| --- | --- | --- |
| `solicitudes` | `access_requested`, `invitation_accepted` | al instante |
| `accesos` | `access_decided/granted/updated/revoked`, `access_expiring` | al instante; vencimiento a 3 días y a 1 día (cron diario) |
| `lluvia` | `lluvia_cargada` | al cargar una lluvia, a quienes tienen acceso vigente salvo quien la cargó; máx. 1 por persona y campo por día |
| `pronostico` | `pronostico_lluvia` | cron diario: ≥ 10 mm previstos a 3 días en campos con acceso vigente; 1 resumen por día |
| `recordatorios` | cualquier otro `type` | lo usa quien llame a `enqueuePush` |

## Activarlo en producción

1. `pnpm --filter api push:keys` → `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`.
2. Cargarlas en las variables de entorno del proyecto de la API en Vercel (y `VAPID_SUBJECT` opcional) y redeployar.
3. Probar en un celular real: Android (Chrome) y iPhone con la app instalada en el inicio.

## Límites de plataforma

- **iOS 16.4+**: solo con la app instalada (Compartir → Agregar a inicio). En Safari común no hay push; el panel lo explica.
- **Android/Chrome**: anda en el navegador y con la app instalada. Si se deniega el permiso, solo se revierte desde los ajustes del navegador (por eso el permiso se pide recién al tocar "Activar avisos").
- La entrega no está garantizada: la campanita es la fuente de verdad. TTL 24 h.
- Plan Hobby de Vercel (un cron por día): lo programado (vencimientos, pronóstico) sale una vez por día (11 UTC = 8:00 en Argentina). Lo inmediato sale tras responder la request (`waitUntil`).

## Privacidad

- El payload va cifrado y trae solo título, texto corto (nombre del campo y tipo) y una ruta interna. Nunca ubicación exacta, teléfonos ni análisis.
- Pronóstico: ubicación pública del campo. No se envía a cuentas demo ni suspendidas. Los 404/410 del servicio de push borran el dispositivo; con 5 fallas seguidas también.
- Al cerrar la cuenta se borran las suscripciones (`ON DELETE CASCADE`).

## Para otras funciones (p. ej. recordatorio de carga rápida de lluvia)

```ts
import { enqueuePush } from '../push/enqueue';
await enqueuePush(db, userId, 'recordatorio_lluvia', { title, body, url: '/campos/<id>/lluvias/nueva', tag }, {
  dedupeKey: `recordatorio:${campoId}:${day}`, // no duplica
  runAt, // opcional: no antes de
});
```

Hoy el cron es diario; un recordatorio a una hora puntual (`runAt`) se procesa en la próxima request de escritura o en el cron, no a la hora exacta, salvo que haya un disparador más frecuente.
