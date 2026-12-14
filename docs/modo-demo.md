# Modo demo: ver la app como responsable o como muestreador

Sirve para recorrer Tranquera de punta a punta desde los dos lados (quien carga el campo y quien
pide acceso) con una sola cuenta, sin registrar cuentas nuevas ni cerrar sesión.

## Cómo se usa

1. Entrá a Tranquera con **tu cuenta de siempre** (la que está habilitada, ver abajo).
2. Abrí **`/demo`** (en producción: `https://tranquera-app.vercel.app/demo`; en local:
   `http://localhost:3000/demo`). Guardala en favoritos: no hay un link en el menú.
   La primera vez te pide la **clave del modo demo** (`DEMO_ACCESS_KEY`). Queda recordada en ese
   navegador por un año; en otro navegador o celular la pedís de nuevo.
3. Tocá **"Entrar como Laura Demo"** (responsable) o **"Entrar como Martín Demo"** (muestreador).
   La primera vez se crean solos los datos demo (tarda unos segundos).
4. Arriba de todo aparece una franja **"Modo demo: estás viendo como …"** con:
   - **Cambiar**: vuelve a `/demo` para pasar a la otra persona.
   - **Volver a mi cuenta**: termina el modo demo y quedás con tu sesión real.
5. **Reiniciar datos demo** (en `/demo`) borra lo que hayas cambiado y deja todo como al principio.

### Qué hay para probar

| Persona | Qué ve |
| --- | --- |
| **Laura Demo** (responsable) | 4 campos: *La Demo Grande* (modo lotes, 2 lotes con polígono, cultivos, lluvias de 12 meses, pluviómetro, análisis de suelo, una novedad), *El Ensayo* (simple, con una solicitud de acceso pendiente de Martín), *Campo Cerrado* y *La Demo Chica* (a unos 12 km de La Demo Grande; Martín tiene acceso, para probar /recorrido). |
| **Martín Demo** (muestreador) | Lector en *La Demo Grande* (el acceso vence en 3 días y medio: sale el aviso) y en *La Demo Chica* (sin vencimiento), solicitud pendiente en *El Ensayo* y nada en *Campo Cerrado* (para probar "pedir acceso"). |

Recorrido sugerido: como Martín pedí acceso a *Campo Cerrado* → "Cambiar" → como Laura aprobalo
desde la notificación → "Cambiar" → como Martín ya ves la ficha completa.

## Quién puede usarlo

Solo las cuentas que cumplen **las tres** condiciones:

- La API tiene `DEMO_MODE=on` (por defecto está apagado).
- El email con el que te registraste está en `DEMO_ALLOWED_EMAILS` (separados por coma).
- Ingresaste la clave `DEMO_ACCESS_KEY` desde esa cuenta (5 intentos por hora). Si no hay clave
  configurada (solo en local), en su lugar se exige el email verificado.

Para cualquier persona fuera de la lista `/demo` dice "Esta página no existe" y la API responde
404, aunque sepa la clave. Cambiar `DEMO_ACCESS_KEY` invalida todos los desbloqueos anteriores.

## Por qué es seguro

- Las cuentas demo usan el dominio reservado `demo.tranquera.invalid`: no se puede entrar con
  contraseña, nadie puede registrarse con ese dominio y ningún email sale hacia ellas.
- Los datos demo están aislados: los usuarios reales no ven los campos demo (ni en la búsqueda ni
  por link) y las cuentas demo no ven ni tocan campos reales (no pueden pedirles acceso ni invitar a
  usuarios reales).
- No cuentan en las métricas de uso.
- Cada entrada, salida o reinicio queda registrado a nombre de tu cuenta real (métrica `demo_*` y
  log `demo.*` en Vercel).
- Las sesiones demo duran 12 horas. Cerrar sesión en modo demo cierra también tu sesión real.

## Configuración

| Dónde | Variables |
| --- | --- |
| Vercel, proyecto `tranquera-api` (Production) | `DEMO_MODE=on`, `DEMO_ALLOWED_EMAILS=<tu email>`, `DEMO_ACCESS_KEY=<clave larga, 16+ caracteres, tipo Sensitive>` |
| `pnpm dev` (`.env`) | ya viene `DEMO_MODE=on` y `DEMO_ALLOWED_EMAILS=admin@campos.test` en `.env.example` |
| `pnpm stack:up` | default del compose: habilitado para `admin@campos.test` (contraseña `campos-dev-2026`) |

Para apagarlo en producción: `DEMO_MODE=off` (o borrar la variable) y volver a desplegar la API.
