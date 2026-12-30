# Contrato de la API: foto de perfil, avisos push y voz del asistente

Datos de la persona y de sus teléfonos. No dependen de la empresa activa:
funcionan con o sin `tid` en el token. Todas las rutas son privadas
(`Authorization: Bearer <tokenAcceso>`) y usan el
[formato de error estándar](auth.md#formato-de-error-estándar). Ninguna recibe
un id de usuario: todo sale del `sub` y el `sid` del token.

Reemplaza a las propuestas del frontend
([`foto-perfil-propuesta.md`](foto-perfil-propuesta.md) y
[`notificaciones-propuesta.md`](notificaciones-propuesta.md)). Las diferencias
con ellas están marcadas como **Cambio**.

## Foto de perfil

### POST /users/me/avatar

Sube la foto o reemplaza la anterior. **Cambio:** `POST` en lugar de `PUT`.

```http
POST /users/me/avatar
Authorization: Bearer eyJ...
Content-Type: multipart/form-data; boundary=...

(un solo campo "foto" con la imagen)
```

En la app (Expo):

```ts
const datos = new FormData();
datos.append('foto', { uri, name: 'foto.jpg', type: 'image/jpeg' } as never);
await fetch(`${URL_API}/users/me/avatar`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${tokenAcceso}` },
  body: datos,
});
```

**200 OK** → `{ "usuario": UsuarioApi }` con `fotoUrl` nueva. **Cambio:** el
usuario completo, igual que `PATCH /users/me/onboarding`, en lugar de solo
`{ fotoUrl }`.

Qué revisa el servidor (la app ya recorta y re-codifica, pero cualquiera puede
llamar a la API sin pasar por ella):
- **Tipo real por la firma** (los primeros bytes): JPEG, PNG o WEBP. No mira
  el `Content-Type` ni el nombre del archivo: un ejecutable renombrado a
  `.jpg` se rechaza.
- **Tope de 5 MB**, cortando la lectura apenas se pasa (no recibe el archivo
  entero para después medirlo). **Cambio:** la propuesta sugería 2 MB; un JPEG
  de 512 × 512 pesa unos 100 KB, así que cualquiera de los dos sobra.
- **Nombre aleatorio** que arma el servidor: `avatares/<usuarioId>/<uuid>.<ext>`,
  con la extensión del tipo real. El nombre que manda la app no se usa nunca.
- **Borra la foto anterior** cuando la nueva ya quedó guardada. Dos subidas a
  la vez no dejan archivos huérfanos.
- **10 subidas por hora** por persona.
- Queda en la bitácora (`usuario.cambiar_foto`, sin empresa).

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | `campos.foto`: no llegó, no es JPEG/PNG/WEBP, vino en otro campo o con más de un archivo. |
| 413 | `ARCHIVO_MUY_GRANDE` | Más de 5 MB. |
| 429 | `DEMASIADOS_INTENTOS` | Más de 10 subidas en una hora. Con `Retry-After`. |

**Pendiente:** volver a codificar la imagen en el servidor (por ejemplo con
`sharp`) para quitar el EXIF y cualquier contenido escondido. Hoy se guarda
tal cual llega; la app ya la re-codifica y quita el GPS, pero una llamada
directa a la API no. Necesita una dependencia nueva, así que se acuerda aparte.

### DELETE /users/me/avatar

Quita la foto: la app vuelve a mostrar las iniciales.

**204 No Content**, idempotente (sin foto no hace nada). Borra el archivo y
deja `usuario.quitar_foto` en la bitácora.

### fotoUrl

Va en el [objeto usuario](auth.md#objeto-usuario) de `register`, `login`,
`refresh`, `me` y el onboarding. `null` = iniciales.

- Con el almacenamiento local es **relativa a la API**:
  `/archivos/avatares/<usuarioId>/<uuid>.jpg`. Con R2/S3 será absoluta. La app
  la resuelve con `new URL(fotoUrl, URL_API)`, que sirve para las dos.
- `GET /archivos/avatares/...` es **pública** (como lo será un bucket): un
  `<Image>` no manda el token. La protege el nombre, con dos UUID aleatorios
  que cambian en cada subida.
- Se sirve con `Content-Type` fijo por el servidor, `X-Content-Type-Options:
  nosniff`, `Content-Security-Policy: default-src 'none'` y
  `Cache-Control: immutable` (una URL nunca cambia de contenido: la foto nueva
  tiene otra URL).
- Una ruta mal formada o con `../` responde `404 NO_ENCONTRADO` sin llegar al
  disco.

## Tokens push

Expo Go no puede recibir avisos push en Android (SDK 53 o más nuevo): hace
falta la build de desarrollo de EAS.

### POST /users/me/push-tokens

Registra o reactiva el token de este teléfono. **Cambio:** la propuesta usaba
`PUT /devices/push-token`.

```json
{ "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]", "plataforma": "android" }
```

- `token`: `ExponentPushToken[...]` o `ExpoPushToken[...]`, con letras,
  números, `-` y `_` entre los corchetes. Hasta 255 caracteres.
- `plataforma`: `android` o `ios`.

**204 No Content**, idempotente. La app lo llama al iniciar sesión (si la
persona dio el permiso) y cada vez que el token cambie.

- El token queda ligado a **esta sesión** (`sid`).
- Si el token era de otra cuenta (otra persona inició sesión en el mismo
  teléfono), **pasa a esta**: un teléfono solo recibe avisos de la última
  cuenta que lo registró.

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | `campos.token` o `campos.plataforma` con formato inválido, o campos de más. |

### DELETE /users/me/push-tokens

Deja de enviar avisos a los teléfonos registrados **en esta sesión**. Los
otros teléfonos de la persona siguen recibiendo. **204 No Content**,
idempotente. Sin cuerpo.

### Cuándo se desactivan solos

Los tokens no se borran: quedan inactivos y vuelven con otro `POST`.

| Cuándo | Cuáles |
|---|---|
| `POST /auth/logout` | Los de esa sesión. |
| Cuenta suspendida al renovar la sesión | Los de esa sesión. |
| `POST /auth/logout-others` | Los de todas las sesiones menos la actual. |
| `POST /auth/password/reset` | Todos los de la persona (también se cierran todas sus sesiones). |
| Se reutilizó un refresh (robo) | Todos los de la persona. |
| Expo responde `DeviceNotRegistered` (app desinstalada o sin permiso) | Ese token. |

## Avisos que se envían

| Evento | Para quién | `title` | `body` | `data` |
|---|---|---|---|---|
| Solicitud aprobada (`approve` o `approve-all`) | Quien pidió unirse | Solicitud aprobada | `<Empresa> aprobó tu solicitud. Ya puedes trabajar con tu equipo.` | `{ "tipo": "solicitud", "id": "<solicitudId>", "estado": "aprobada" }` |
| Solicitud rechazada | Quien pidió unirse | Solicitud no aprobada | `Tu solicitud a <Empresa> no fue aprobada.` | `{ "tipo": "solicitud", "id": "<solicitudId>", "estado": "rechazada" }` |

Mensaje que llega a Expo (`https://exp.host/--/api/v2/push/send`):

```json
{
  "to": "ExponentPushToken[...]",
  "title": "Solicitud aprobada",
  "body": "ACCONS S.A.S. aprobó tu solicitud. Ya puedes trabajar con tu equipo.",
  "data": { "tipo": "solicitud", "id": "5b0c...", "estado": "aprobada" },
  "sound": "default",
  "channelId": "avisos"
}
```

Reglas:
- **Nada sensible en el texto**: se ve con el teléfono bloqueado. Solo el
  nombre de la empresa y el resultado. `data` lleva solo tipo e ids: la app
  pide el detalle con su sesión (`GET /join-requests/me`).
- Se envían a todos los teléfonos activos de la persona, **después** de
  guardar la decisión y sin que la respuesta espere a Expo. Si Expo falla, la
  aprobación sigue aprobada y la ruta responde igual.
- Son avisos de la cuenta: no dependen de los interruptores del onboarding
  5/5 ("Plazos y audiencias", "Resumen diario").
- Canal de Android `avisos` (la app lo crea al pedir el permiso).

**Pendiente:**
- Aviso a los administradores cuando llega una solicitud nueva (B39).
- Revisar los recibos de Expo (llegan minutos después): hace falta una cola
  (BullMQ). Hoy solo se leen los tickets de la respuesta, que ya traen la
  mayoría de los `DeviceNotRegistered`.

## Voz del asistente

Con qué voz y a qué velocidad el asistente lee sus respuestas
([`POST /ia/tts`](ia.md#post-iatts)). Es de la persona, no de la empresa, y
no necesita clave de IA para guardarse. Se guarda en `perfiles`
(`voz_asistente`, `velocidad_voz`); null es el valor por defecto.

### GET /users/me/voice

**200 OK**

```json
{
  "preferencias": { "vozAsistente": "Kore", "velocidadVoz": 1 },
  "opciones": {
    "voces": ["Achernar", "Achird", "…", "Zubenelgenubi"],
    "velocidad": { "minimo": 0.5, "maximo": 2, "porDefecto": 1 },
    "vozPorDefecto": "Kore"
  }
}
```

Sin nada guardado devuelve `Kore` y `1`. `opciones` sirve para armar el
selector sin copiar la lista en la app.

### PATCH /users/me/voice

```json
{ "vozAsistente": "Puck", "velocidadVoz": 1.25 }
```

Uno o los dos campos; `null` vuelve al valor por defecto y un campo que no se
manda no cambia. Idempotente. Responde lo mismo que el GET. Crea el perfil si
la persona todavía no terminó el onboarding.

| Estado | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Voz fuera de la lista (`campos.vozAsistente`), velocidad fuera de 0.5–2 (`campos.velocidadVoz`), cuerpo vacío o campo desconocido |
| 401 | `NO_AUTENTICADO`… | Sin sesión |

## Configuración (backend)

| Variable | Valores | Por defecto |
|---|---|---|
| `ALMACENAMIENTO_TRANSPORTE` | `local` (carpeta del disco) o `memoria` (solo pruebas; en producción no arranca) | `local` |
| `ARCHIVOS_CARPETA` | Carpeta de `local`, ignorada por Git | `uploads` |
| `NOTIFICACIONES_TRANSPORTE` | `expo`, `consola` (el aviso sale en el log) o `memoria` (pruebas). En producción solo `expo`. | `expo` en producción, `consola` en lo demás |
| `EXPO_ACCESS_TOKEN` | Solo si el proyecto de Expo tiene "push security" activado | — |

Las pruebas e2e imponen `memoria` en los dos, por encima del `.env`.
