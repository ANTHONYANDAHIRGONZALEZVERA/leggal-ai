# Notificaciones push: propuesta del frontend

> **Ya implementada.** El contrato está en [`usuarios.md`](usuarios.md#tokens-push),
> que manda sobre esta propuesta. Se conserva porque el código de la app la
> cita; se borra cuando la app pase a usar el contrato.

> **Propuesta, no contrato.** Las notificaciones push están en "Después" en el
> plan de las semanas 1 y 2. Se deja escrita para programarla junto con B40
> (aprobar o rechazar solicitudes). Cuando el backend la implemente, su
> contrato en `docs/api/` manda y este archivo se borra.

## Qué hace hoy la app
- Al enviar una solicitud con código (4/5), si la persona todavía no decidió el
  permiso, se le ofrecen los avisos ("Te avisamos cuando ACCONS S.A.S. apruebe
  tu solicitud"). **Nunca es obligatorio**: con "Ahora no" la solicitud sigue
  enviada (regla 4.5.4 de la App Store). En "Solicitud enviada", sin permiso,
  se ofrece "Activar" (o "Abrir Ajustes" si quedó bloqueado).
- En el onboarding 5/5 la persona activa "Plazos y audiencias" o "Resumen
  diario". Antes del aviso del sistema se muestra la pantalla de permiso del
  diseño (PermisoSistema).
- Si da el permiso, la preferencia se envía con el onboarding
  (`preferencias.notificaciones` en `PATCH /users/me/onboarding`).
- **Registra el teléfono para push** (`features/notificaciones/push.ts`): con
  sesión y permiso concedido, pide el token a Expo y lo envía a
  `POST /users/me/push-tokens` (contrato del backend en `docs/api/usuarios.md`).
  Lo hace al abrir la app, al entrar, al conceder el permiso y al volver de
  Ajustes. En Expo Go no lo intenta: desde el SDK 53, en Android pedir el token
  ahí lanza un error. Para probar los push hace falta la build de desarrollo
  (`npm run android`).
- Con la app abierta, los avisos se muestran (`setNotificationHandler`). El
  canal de Android "avisos" (el mismo que usa el backend) se crea al abrir la app.

## Lo que falta y quién lo hace
| Paso | Quién | Qué |
|---|---|---|
| 1 | Frontend | ~~Obtener el token push y enviarlo al backend~~. Hecho: `push.ts` y `use-registro-push.ts`. |
| 2 | Backend | Guardar los tokens por persona y dispositivo (ruta de abajo). |
| 3 | Backend | Enviar el aviso cuando pase algo (tabla de eventos) por el servicio push de Expo. |
| 4 | Los dos | Credenciales de Firebase (FCM V1) cargadas en EAS para Android; en iOS las gestiona EAS. |

## Rutas propuestas
Privadas (`Authorization: Bearer <tokenAcceso>`), con el formato de error de
[`auth.md`](auth.md#formato-de-error-estándar).

### `PUT /devices/push-token`
Registra o actualiza el token de este dispositivo. Idempotente.
```json
{ "token": "ExponentPushToken[xxxxxxxx]", "plataforma": "android" }
```
- **204**.
- Guardar con: usuario, token (único), plataforma, sesión (`sid`) y fecha de
  último uso. Si el mismo token ya era de otra persona (otro usuario en el
  mismo teléfono), pasa a la persona nueva.

### `DELETE /devices/push-token`
Al cerrar sesión, borra el token de **esta sesión** para que el teléfono deje
de recibir avisos de esa cuenta. **204**, idempotente.
- Recomendado: hacerlo también dentro de `POST /auth/logout`, por si la app
  no alcanza a llamar.

## Cuándo enviar (primeros eventos)
| Evento | Para quién | Texto sugerido | Datos (`data`) |
|---|---|---|---|
| Solicitud aprobada (B40) | Quien pidió unirse | "ACCONS S.A.S. aprobó tu solicitud. Ya puedes trabajar con tu equipo." | `{ "tipo": "solicitud", "id": "sol-1", "estado": "aprobada" }` |
| Solicitud rechazada (B40) | Quien pidió unirse | "Tu solicitud a ACCONS S.A.S. no fue aprobada." | `{ "tipo": "solicitud", "id": "sol-1", "estado": "rechazada" }` |
| Nueva solicitud (B39) | Administradores de la empresa | "Andrea Ruiz pidió unirse como Abogado/a." | `{ "tipo": "solicitudes_pendientes" }` |

Los avisos de solicitudes son de la cuenta (como un correo de seguridad): se
envían si hay permiso, sin depender de los interruptores del 5/5. "Plazos y
audiencias" y "Resumen diario" se respetan cuando existan esas funciones.

## Reglas
- **Nada sensible en el texto del aviso**: se ve en la pantalla bloqueada. Solo
  el nombre de la empresa y el resultado; nunca datos de casos ni de clientes.
- `data` lleva solo tipo e ids; la app pide el detalle a la API con su sesión.
- Envío en lotes (hasta 100 por petición) con el SDK de Expo para Node
  (`expo-server-sdk`), y revisar los recibos: si llega `DeviceNotRegistered`,
  borrar ese token.
- Canal de Android: `avisos` (la app ya lo crea al pedir el permiso).
- Si el envío falla, no se cae la acción principal (aprobar sigue aprobado).
