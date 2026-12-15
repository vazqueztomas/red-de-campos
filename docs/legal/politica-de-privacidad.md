# Política de Privacidad de Red de Campos

> **BORRADOR: debe revisarlo un abogado antes del lanzamiento.**
>
> Este texto es un borrador de trabajo redactado por el equipo de producto. No es asesoramiento legal y no está aprobado para su publicación. Todo lo marcado como `[COMPLETAR: ...]` falta definir.

**Versión:** 2026-12 · **Vigencia desde:** [COMPLETAR: fecha de lanzamiento]

## 1. Quién es el responsable de tus datos

El responsable del tratamiento es [COMPLETAR: razón social], CUIT [COMPLETAR: CUIT], con domicilio en [COMPLETAR: domicilio legal] (el "Operador", "nosotros"). Contacto para temas de datos personales: [COMPLETAR: email de privacidad].

Registro de la base de datos ante la Agencia de Acceso a la Información Pública (AAIP): [COMPLETAR: número de inscripción o estado del trámite].

Esta política se aplica junto con los [Términos y Condiciones](./terminos-y-condiciones.md) y se basa en la Ley 25.326 de Protección de los Datos Personales y su normativa complementaria. [COMPLETAR: el abogado debe confirmar la normativa vigente al momento del lanzamiento, incluida cualquier reforma o nueva ley de datos personales.]

## 2. Qué datos recogemos

**Datos de tu cuenta**
- Email, contraseña (guardada solo como hash, nunca en texto plano), nombre, teléfono (opcional), actividad (productor, muestreador, agrónomo, contratista, otro) y empresa (opcional).
- Verificación de email y datos de sesión (identificador de sesión cifrado, vencimiento, navegador o dispositivo).
- Versión de los Términos que aceptaste, fecha, y tu decisión sobre la casilla de datos agregados.

**Datos del campo que cargás (si sos responsable o editor)**
- Nombre, localidad, provincia y partido, **ubicación exacta**, superficie, indicaciones de cómo llegar, nombre y teléfono de contacto, foto, y si querés mostrar tu nombre.
- Lluvias y pluviómetros, lotes (con contorno o punto), cultivos por campaña, análisis de suelo (valores y PDF del laboratorio), novedades con fotos.

**Datos de actividad en el Servicio**
- Solicitudes de acceso y sus mensajes, invitaciones, aprobaciones y rechazos, notificaciones.
- Reportes de campos que hiciste o que recibió un campo tuyo.
- Eventos de uso (búsqueda realizada, ficha vista, acceso solicitado o aprobado, lluvia o análisis cargado), asociados a tu usuario y, cuando corresponde, al campo. Solo se guarda el tipo de evento y la fecha: no el texto que buscaste ni tu ubicación.
- Si usás "cerca de mí", la ubicación de tu dispositivo se usa **solo en el momento** para ordenar la búsqueda por distancia. No la guardamos en la base de datos.

**Opiniones que nos mandás**
- Si usás "Tu opinión": el puntaje, el tipo (idea, problema, elogio u otro), el texto que escribas (opcional), si aceptás que te contactemos y, en ese caso, el medio de contacto que indiques, la pantalla y la versión de la app desde donde la enviaste y la fecha. Si tenés sesión, la opinión queda asociada a tu cuenta; si no, es anónima. Solo la ve el equipo de Tranquera. Pedimos que no incluyas datos sensibles en el texto.

**Datos técnicos**
- Dirección IP, para seguridad y límites de uso (por ejemplo, intentos de inicio de sesión). El servidor registra cada pedido en sus logs técnicos (fecha, ruta, IP y resultado). El navegador o dispositivo de cada sesión se guarda junto con la sesión. [COMPLETAR: definir cuánto tiempo conserva los logs el proveedor de alojamiento.]

No pedimos datos sensibles en el sentido de la Ley 25.326 (origen racial, opiniones políticas, salud, etc.). Pedimos que no los cargues en campos de texto libre.

## 3. Para qué usamos los datos

1. Crear y mantener tu cuenta y autenticarte.
2. Mostrar los campos en la búsqueda y gestionar solicitudes, invitaciones y accesos.
3. Mostrar los datos cargados a quienes el responsable autorizó.
4. Enviarte avisos del Servicio (solicitudes, decisiones, invitaciones, "tu acceso vence en 3 días") por la app, por email y, si los activás en tu dispositivo, como avisos push (también "llovió en tu campo" y un resumen de pronóstico de lluvia). No enviamos publicidad sin tu consentimiento.
5. Prevenir fraude, duplicados y abusos, y moderar reportes.
6. Medir y mejorar el Servicio (métricas de uso).
7. **Solo si lo aceptás**: generar datos agregados y anonimizados (sección 6).
8. Cumplir obligaciones legales.

**Base del tratamiento.** Ejecución del contrato (prestarte el Servicio), tu consentimiento (datos agregados, ubicación del dispositivo), intereses legítimos (seguridad y mejora) y obligaciones legales. [COMPLETAR: la Ley 25.326 exige consentimiento libre, expreso e informado (art. 5); el abogado debe validar la base para cada finalidad.]

## 4. Ubicación aproximada y ubicación exacta

- Cuando creás un campo, marcás su punto exacto en el mapa. Esa **ubicación exacta es privada**.
- Para que el campo pueda aparecer en búsquedas sin revelar dónde está, generamos una **ubicación aproximada (~5 km)**: el punto real se desplaza al azar una distancia de entre 1 y 3 km y **queda fijo** desde la creación. Se fija a propósito: si cambiara en cada consulta, se podría promediar el resultado para descubrir el punto real. Las distancias de la búsqueda se muestran redondeadas a 5 km y el mapa muestra círculos aproximados.
- La ubicación exacta, las indicaciones de cómo llegar y los contactos **solo los ve quien tiene un acceso vigente** otorgado por el responsable, porque un campo es un lugar de trabajo y de bienes (maquinaria, insumos, cosecha) y no queremos facilitar visitas o robos por parte de desconocidos. Quien no tiene permiso ve únicamente la ficha pública. **Excepción que decide el responsable:** puede elegir que cualquier usuario registrado vea, sin necesitar invitación ni acceso, las **lluvias** del campo (acumulados de la campaña y las últimas lluvias cargadas, sin notas) o las lluvias y los **cultivos de la campaña** (solo sus nombres). Por defecto no se comparte nada de esto, y el responsable puede cambiarlo o quitarlo cuando quiera. Los campos que comparten sus lluvias también aportan al **mapa de lluvias de la zona**: se agrupan por zonas de unos 25 km según la ubicación aproximada, se muestra la mediana de la zona y solo cuando hay al menos 3 campos, de modo que no se puede ver ni deducir el dato de un campo puntual. Aun así, nunca se muestran la ubicación exacta, los lotes, los análisis de suelo ni las novedades.
- Tenemos controles para verificar que los servicios abiertos no devuelvan la ubicación exacta.
- La superficie se muestra en rangos (<100, 100–500, 500–1000, 1000–5000 y >5000 ha) para quien no tiene acceso.
- Podés marcar el campo como **oculto en la búsqueda**.

## 5. Quién ve tus datos: roles y permisos por campo

| Quién | Qué ve |
|---|---|
| Cualquier usuario registrado | Ficha pública (nombre, localidad, provincia y partido, ubicación aproximada, superficie en rango, y tu nombre solo si lo permitís), y además las lluvias o los cultivos de la campaña solo si el responsable eligió compartirlos. Si el campo no está oculto. |
| Lector con acceso vigente | Ficha completa: ubicación exacta, lotes, lluvias, análisis de suelo y PDF, novedades y contacto. Puede crear novedades. |
| Editor con acceso vigente | Lo mismo que el lector, y además carga y edita lluvias, lotes, análisis y novedades. |
| Responsable | Todo lo anterior, más la gestión del campo y los accesos. Ve quién pidió acceso, con su nombre, actividad, empresa y mensaje. |
| Administradores del Servicio | Pueden ver reportes y datos necesarios para moderar y dar soporte. [COMPLETAR: definir y limitar el acceso del personal a los datos de campos.] |

**Vencimiento de accesos.** El responsable puede dar accesos con vencimiento. Por defecto, el lector vence a los 30 días y el editor no vence. Al vencer o revocarse, dejás de ver el campo y la copia guardada en tu dispositivo se borra la próxima vez que se conecte. Al cerrar sesión se borra toda la copia local. Los datos que viste mientras tuviste acceso pueden haber sido copiados por vos; por eso los Términos te obligan a mantenerlos confidenciales.

**Lo que ven otros de tus datos de cuenta.** Un responsable al que le pedís acceso ve tu nombre, actividad, empresa y mensaje. Los miembros de un campo pueden ver quién más tiene acceso. [COMPLETAR: confirmar con producto qué datos del miembro ve cada rol.]

## 6. Datos agregados y anonimizados: consentimiento separado y opcional

- Al registrarte vas a ver **una casilla distinta** de la aceptación de Términos y de esta Política, **desmarcada por defecto**. Si la marcás, aceptás que usemos datos de tus campos y de tu actividad de forma **agregada y anonimizada** (por ejemplo, promedios de lluvia por zona, tendencias de análisis de suelo, estadísticas de uso) para análisis, para mejorar el Servicio y para elaborar o proveer estudios, indicadores o productos de información a terceros. [COMPLETAR: definir con negocio y abogado los usos y destinatarios permitidos, y si hay contraprestación.]
- **No es obligatorio** marcarla. Si no la marcás, el Servicio funciona igual y tus datos no entran en esos análisis. [COMPLETAR: la métrica de uso interno básica, ¿requiere consentimiento? Validar.]
- Los resultados **no** incluyen tu nombre, email, teléfono, el nombre del campo, la ubicación exacta ni datos que permitan identificarte de forma razonable. Agrupamos por zonas y períodos con un mínimo de campos para evitar identificar a un establecimiento. [COMPLETAR: umbral mínimo y técnica de anonimización; el abogado debe confirmar que el resultado es anónimo y no solo seudonimizado, porque solo así queda fuera de la ley de datos personales.]
- Guardamos tu decisión y la fecha. **Podés cambiarla cuando quieras** desde tu perfil; cada cambio queda registrado. Si la retirás, dejamos de usar tus datos en análisis futuros. No podemos deshacer lo ya incorporado de forma irreversible en resultados anónimos. [COMPLETAR: confirmar el alcance de la revocación.]

## 7. Con quién compartimos datos

No vendemos tus datos personales. Los compartimos solo con:

- **Otros usuarios**, según los permisos descritos arriba.
- **Proveedores de servicios** que nos ayudan a operar (encargados del tratamiento), con obligaciones de confidencialidad y seguridad:
  - Alojamiento de base de datos y servidor: [COMPLETAR: proveedor] (región: São Paulo, Brasil).
  - Almacenamiento de fotos y PDF: Vercel Blob (store privado). [COMPLETAR: confirmar región y condiciones.]
  - Envío de emails: Resend. [COMPLETAR: confirmar condiciones.]
  - Mapas e imágenes satelitales: [COMPLETAR: proveedores, p. ej. Esri World Imagery y proveedor de mapa base]. Al ver el mapa, el proveedor puede recibir tu IP.
- **Autoridades**, cuando una ley o una orden judicial lo exija.
- **Terceros en una reorganización societaria**, con aviso previo. [COMPLETAR: revisión legal.]

**Transferencias internacionales.** Algunos proveedores están o pueden tratar datos fuera de la Argentina (Brasil, Estados Unidos y otros). La Ley 25.326 (art. 12) prohíbe transferir datos a países sin nivel de protección adecuado, salvo excepciones (consentimiento, contratos con garantías, cláusulas modelo aprobadas por la AAIP, entre otras). [COMPLETAR: el abogado debe verificar la adecuación de cada destino, las cláusulas contractuales con cada proveedor y si hace falta el consentimiento expreso del usuario.]

## 8. Cuánto tiempo conservamos los datos

[COMPLETAR: todos los plazos son una propuesta técnica y deben ser validados por el abogado.]

| Dato | Conservación propuesta |
|---|---|
| Cuenta y perfil | Mientras la cuenta esté activa; borrado o anonimización tras la baja (ver sección 9). |
| Sesiones | Hasta 30 días desde el inicio, o hasta cerrar sesión. |
| Enlaces de email (aprobación, verificación, recuperación) | Se guarda solo un hash, de un solo uso; vencen (aprobación de acceso: 7 días; invitación: 14 días; verificación de email: 7 días; recuperación de contraseña: 1 hora). |
| Datos del campo, lluvias, análisis, novedades, archivos | Mientras el campo exista. Al borrarlo, deja de ser accesible de inmediato. Hoy queda marcado como borrado en la base y todavía no hay un proceso que lo elimine definitivamente: [COMPLETAR: definir plazo y sumar el borrado definitivo antes del lanzamiento]. |
| Solicitudes de acceso, invitaciones y reportes | [COMPLETAR: plazo] desde que se resuelven. |
| Eventos de uso | [COMPLETAR: plazo, o anonimización pasado un tiempo]. |
| Registro de consentimientos | Se conserva para poder demostrar qué aceptaste y cuándo: [COMPLETAR: plazo]. |
| Copias de seguridad | Hasta [COMPLETAR] días después del borrado. |
| Datos agregados y anonimizados | Sin límite de tiempo, porque ya no son datos personales. |

Podemos conservar ciertos datos más tiempo cuando la ley lo exija o para defendernos en reclamos.

## 9. Tus derechos: acceso, rectificación, actualización y supresión

La Ley 25.326 te reconoce, entre otros, estos derechos:

- **Acceso**: saber qué datos tuyos tenemos, su origen y para qué los usamos. Es gratuito y puede ejercerse en intervalos no inferiores a seis meses, salvo que acredites un interés legítimo (art. 14).
- **Rectificación, actualización o supresión** de datos inexactos, desactualizados o que ya no sean necesarios (art. 16). Podés corregir la mayoría desde tu perfil.
- **Confidencialidad y bloqueo**, y **revocar** tu consentimiento cuando quieras (por ejemplo, la casilla de datos agregados).

**Cómo ejercerlos:** escribinos a [COMPLETAR: email de privacidad] indicando tu nombre y el email de tu cuenta, y qué querés pedir. Podemos pedirte que acredites tu identidad. Respondemos dentro de los plazos de ley (el Decreto 1558/2001 prevé 10 días corridos para el acceso y 5 días hábiles para rectificación o supresión). [COMPLETAR: el abogado debe verificar los plazos vigentes.]

**Baja de la cuenta.** Podés pedirla por el mismo medio. [COMPLETAR: hoy la app no tiene un botón "Eliminar cuenta" y la baja se haría a mano; decidir si se agrega antes del lanzamiento.] Al darte de baja: eliminamos o anonimizamos tus datos de cuenta; tus sesiones se cierran; si sos el único responsable de un campo, antes debés transferirlo o borrarlo; lo que cargaste en campos de otros (por ejemplo, lluvias o novedades) puede conservarse sin tu identificación personal para no alterar el registro del campo. [COMPLETAR: validar con el abogado este tratamiento.]

**Derecho a reclamar.** La **Agencia de Acceso a la Información Pública (AAIP)**, órgano de control de la Ley 25.326, tiene la atribución de atender denuncias y reclamos de quienes consideren vulnerados sus derechos. [COMPLETAR: texto exacto de la leyenda y datos de contacto vigentes de la AAIP, que deben figurar en la política; verificar.]

## 10. Seguridad

Aplicamos medidas técnicas y organizativas razonables: conexiones cifradas (HTTPS), contraseñas con hash robusto, tokens de email de un solo uso guardados como hash, enlaces de archivos firmados que vencen a los 10 minutos, control de permisos centralizado por campo, límites de uso contra abusos y controles automáticos de privacidad. Ningún sistema es infalible. Si ocurre un incidente de seguridad que te afecte, te lo informaremos. [COMPLETAR: procedimiento de notificación de incidentes y obligaciones aplicables.] Cuidá tu contraseña y no compartas tu cuenta ni los enlaces de aprobación.

## 11. Dispositivo y almacenamiento local

Para funcionar sin señal, la aplicación guarda en tu dispositivo una copia de las fichas de campos que abriste y de las lluvias y opiniones pendientes de envío. Esa copia se borra al cerrar sesión o al perder el acceso. Si compartís el dispositivo, cerrá sesión. Si activás los avisos push, guardamos un identificador técnico de tu navegador (el endpoint y las claves que el propio navegador genera) hasta que los desactives, cierres la cuenta o el servicio de avisos del navegador (Google, Apple o Mozilla, según el dispositivo) lo dé de baja. Esos servicios intermedian la entrega; el contenido del aviso viaja cifrado y solo incluye el nombre del campo y el tipo de aviso. Podés elegir qué avisos recibir o desactivarlos cuando quieras. Usamos una sola cookie, la de sesión, necesaria para el funcionamiento (httpOnly, segura, dura hasta 30 días o hasta cerrar sesión). Hoy no usamos cookies de publicidad ni analítica de terceros. [COMPLETAR: si se agregan, sumar el aviso y el consentimiento correspondientes.]

## 12. Menores de edad

El Servicio es para mayores de 18 años. Si detectamos una cuenta de un menor, la cerraremos. [COMPLETAR: confirmar edad mínima.]

## 13. Cambios en esta política

Podemos modificar esta política. Cada versión tiene un identificador (esta es la **2026-12**) y guardamos qué versión aceptaste. Si el cambio es importante, te avisaremos y te pediremos que la aceptes de nuevo. Si los cambios afectan la casilla de datos agregados, te volveremos a pedir tu decisión.

## 14. Contacto

- Email de privacidad: [COMPLETAR: email]
- Domicilio: [COMPLETAR: domicilio legal]
- Responsable o área de datos personales: [COMPLETAR: nombre o área]
