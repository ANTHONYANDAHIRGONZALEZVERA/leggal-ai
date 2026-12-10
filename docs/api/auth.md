# Contrato de la API: autenticación (B03)

> Estado: **borrador para revisión** · Semana 1 · Responsable backend: Joel ·
> Lo usa el frontend en F09 (cliente de la API) y F11 (mock).
>
> Si algo de este contrato cambia, se cambia primero aquí, en una PR que
> revisen los dos, y después en el código.

Cubre `register`, `login`, `refresh`, `logout`, `logout-others` (B30),
`me`, `switch-tenant` (cambio de empresa, B45) y los códigos por correo
(B27, B28 y B29). Crear empresas, unirse con un código y el onboarding están
en [`empresas.md`](empresas.md). Entrar con Google (B32) está en
[`POST /auth/google`](#post-authgoogle-b32).

## Convenciones generales

| Tema | Regla |
|---|---|
| URL base | `EXPO_PUBLIC_API_URL` en la app. Local: `http://localhost:3000`. |
| Formato | JSON en UTF-8 (`Content-Type: application/json`). |
| Nombres de campos | En español y en `camelCase`, sin tildes ni eñes (`contrasena`, `tokenAcceso`). |
| Fechas | Texto ISO 8601 en UTC: `2026-11-17T14:05:00.000Z`. |
| Identificadores | UUID v4 en texto. |
| Autenticación | Cabecera `Authorization: Bearer <tokenAcceso>` en las rutas protegidas. |
| Dispositivo | El backend lo **detecta solo** con las cabeceras que ya envía cada cliente: Client Hints (`Sec-CH-UA`, `Sec-CH-UA-Platform`, `Sec-CH-UA-Mobile`) y `User-Agent`. `X-Dispositivo: android`, `ios` o `web` sigue aceptándose, pero **solo como respaldo** cuando las anteriores no dicen nada (la app puede seguir enviándola). Se guarda como objeto en `sesiones.dispositivo` y en `auditoria.detalle.dispositivo` ([ver abajo](#objeto-dispositivo)). Nada de esto rechaza la petición. |
| Versión de la app | Cabecera **opcional** `X-Version-App` con la versión de la app (`1.0.0`). Sirve para saber desde qué versión se hizo una acción cuando hay que dar soporte o revisar la auditoría. Se guarda en los logs y en el `detalle` de `auditoria`. Si falta o no tiene la forma `número.número.número`, se ignora; no se rechaza la petición. |
| Correo | El backend lo guarda recortado y en minúsculas, igual que el formulario de la app. |
| Seguridad HTTP | Cabeceras de helmet, CORS cerrado y un **límite global por IP** (300 peticiones por minuto por defecto, `LIMITE_PETICIONES_POR_MINUTO`) que responde `429 DEMASIADOS_INTENTOS` con `Retry-After` ([seguridad-http.md](seguridad-http.md)). |

### Objeto dispositivo

Lo arma el backend (`src/comun/peticion/dispositivo.ts`, sin librerías
externas). No es una prueba de identidad: cualquiera puede escribir estas
cabeceras. Sirve de contexto para leer la bitácora y las sesiones.

```json
{
  "plataforma": "android",
  "cliente": "navegador",
  "movil": true,
  "navegador": "Chrome 131",
  "fuente": "client-hints",
  "userAgent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
}
```

| Campo | Valores |
|---|---|
| `plataforma` | `android`, `ios`, `windows`, `macos`, `linux`, `chromeos` o `desconocida` |
| `cliente` | `app` (la app nativa: `okhttp` en Android, `CFNetwork` en iOS, Expo), `navegador` o `desconocido` |
| `movil` | `true`, `false` o `null` si ninguna cabecera lo dice |
| `navegador` | `"Chrome 131"`, `"Safari 18"`, `"Edge 131"`...; `null` en la app nativa |
| `fuente` | De dónde salió la plataforma: `client-hints`, `user-agent`, `x-dispositivo` o `ninguna` |
| `userAgent` | El `User-Agent` recortado a 256 caracteres, o `null` |

Orden: las Client Hints mandan (Chrome congela su `User-Agent`: en Android
siempre dice "Android 10; K"); el `User-Agent` completa lo que falte; y
`X-Dispositivo` solo se usa si ninguna de las dos dijo la plataforma.

## Tokens

Las formas de entrar (correo, Google y, más adelante, Facebook) terminan igual:
el backend crea una fila en `sesiones` y entrega dos tokens.

| Token | Qué es | Dónde lo guarda la app | Vence |
|---|---|---|---|
| `tokenAcceso` | JWT firmado por el backend | Solo en memoria (Zustand) | **15 minutos** |
| `tokenRefresco` | Cadena aleatoria opaca, sin datos dentro. En la base solo se guarda su hash. | `expo-secure-store` | **30 días**, y **rota en cada uso** |

### Contenido del token de acceso

```json
{
  "sub": "8f1c2d7a-3b4e-4f6a-9c1d-2e3f4a5b6c7d",
  "tid": null,
  "sid": "b2a4c6e8-1d3f-4a5b-8c7d-9e0f1a2b3c4d",
  "iat": 1795442700,
  "exp": 1795443600
}
```

| Campo | Significado |
|---|---|
| `sub` | Id del usuario. |
| `tid` | Id de la empresa activa (`tenant_id`). Es **`null`** hasta que la persona crea o elige una empresa (semana 2, `POST /tenants` y `POST /auth/switch-tenant`). |
| `sid` | Id de la sesión. Permite revocarla aunque el token todavía no haya vencido. |
| `iat` / `exp` | Emitido y vence, en segundos Unix. `exp - iat = 900`. |

Reglas:

- Los **permisos no van dentro del JWT**. El backend los consulta en cada
  petición, para que un cambio de rol aplique de inmediato y no 15 minutos
  después.
- El `tenant_id` de una petición sale **siempre** de `tid`, nunca del cuerpo ni
  de la URL.
- La app solo lee `exp` del token, para renovarlo cuando falten menos de 60
  segundos. No debe decidir permisos con lo que hay dentro.

### Rotación y robo del refresh token

1. Cada `POST /auth/refresh` entrega un par nuevo y marca el refresh anterior
   como usado.
2. Si llega un refresh **ya usado**, se toma como robo: se revocan **todas** las
   sesiones de esa persona y la respuesta es `401 SESION_REVOCADA`. La app
   borra la sesión local y vuelve al login.
3. **El cliente nunca debe enviar dos `POST /auth/refresh` a la vez con el
   mismo token.** Tiene que serializarlos: un solo refresh en curso, cuyo
   resultado comparten todas las peticiones que esperan, y guardar siempre el
   **último** par recibido. Si dos refresh simultáneos llegan al servidor, cada
   uno recibe un par distinto (el segundo entra por la ventana de gracia del
   punto 4 y deja sin efecto el primero). Si después la app usa el par que
   quedó sin efecto, pasados los 30 s se detecta como reutilización (punto 2)
   y se **revocan todas las sesiones** de la persona.

   Lo mismo con `POST /auth/switch-tenant` (y con las rutas que devuelven
   una sesión nueva, como `POST /tenants`): **pasan por la misma cola** que
   el refresh. Cambiar de empresa revoca el refresh vigente, así que un
   refresh enviado a la vez recibiría `401 SESION_REVOCADA`.
4. En red móvil la respuesta del refresh se puede perder después de que el
   servidor ya rotó el token, y la app reenviaría el anterior. Para que eso no
   cierre todas las sesiones, hay una **ventana de gracia de 30 segundos**:
   si un refresh ya usado llega dentro de los 30 s siguientes a su rotación,
   el servidor no revoca nada; emite un par nuevo para la misma familia
   (mismo `sid`) y deja sin efecto el par que se perdió. No exige que el
   dispositivo coincida. El par nuevo queda en la empresa **más
   reciente** de la sesión: si entre medio hubo un `switch-tenant`, conserva
   la empresa nueva. Pasados los 30 s, se aplica el punto 2.

## Formato de error estándar

Todas las respuestas con error (4xx y 5xx) tienen esta forma:

```json
{
  "codigo": "VALIDACION",
  "mensaje": "Revisa los datos marcados.",
  "campos": {
    "correo": "Ingresa un correo válido",
    "contrasena": "Mínimo 8 caracteres"
  }
}
```

| Campo | Tipo | Significado |
|---|---|---|
| `codigo` | texto | Código estable en `MAYUSCULAS_CON_GUION_BAJO`. La app decide qué hacer con él; **nunca** con el texto de `mensaje`. |
| `mensaje` | texto | Frase en español que se puede mostrar a la persona. |
| `campos` | objeto o `null` | Solo en errores de validación: nombre del campo → mensaje. En los demás errores es `null`. |

Códigos del formato de error. El backend los usa en todas las rutas, no solo en las de autenticación:

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Falta un campo, sobra uno o tiene un formato inválido. Trae `campos`. |
| 401 | `NO_AUTENTICADO` | No llegó la cabecera `Authorization: Bearer <token>` (o no tiene ese formato). |
| 401 | `TOKEN_INVALIDO` | El token de acceso no tiene una firma válida (HS256), está mal formado o su contenido no es el esperado. La app intenta un refresh. |
| 401 | `TOKEN_EXPIRADO` | El token de acceso venció (15 minutos). La app intenta un refresh. |
| 401 | `CREDENCIALES_INVALIDAS` | Correo o contraseña incorrectos. Es el mismo mensaje en los dos casos, para no revelar qué correos existen. |
| 401 | `REFRESCO_INVALIDO` | El refresh no existe o venció. La app vuelve al login. |
| 401 | `SESION_REVOCADA` | La sesión fue cerrada, se reutilizó un refresh ya usado o la cuenta se suspendió mientras la sesión estaba abierta. La app vuelve al login. |
| 401 | `GOOGLE_TOKEN_INVALIDO` | `POST /auth/google`: Google no confirma el idToken (firma, vencido o emitido para otra app). La app vuelve a abrir el selector de Google. |
| 403 | `USUARIO_INACTIVO` | La cuenta está suspendida o dada de baja. |
| 403 | `GOOGLE_CORREO_NO_VERIFICADO` | `POST /auth/google`: la cuenta de Google no tiene el correo verificado. |
| 403 | `EMPRESA_NO_ELEGIDA` | La ruta es de una empresa, pero el token no trae ninguna (`tid: null`). La app lleva a "Elige tu espacio". Detalle en [permisos.md](permisos.md). |
| 403 | `SIN_ACCESO_EMPRESA` | La persona no es miembro de la empresa (la del token, la que pide en `switch-tenant`, o una ruta `/tenants/:id` con otra empresa que la del token) o su membresía no está activa (en espera, suspendida, rechazada o cancelada). También al canjear un código de una empresa donde está suspendida. La app refresca `/auth/me` para actualizar sus empresas. |
| 403 | `SIN_PERMISO` | Es miembro activo, pero su rol no tiene el nivel pedido en ese módulo. La app muestra "No tienes permiso". |
| 403 | `ESPACIO_PERSONAL` | Ruta de administración de una empresa (códigos, solicitudes, miembros, datos, roles o bitácora) llamada desde el espacio personal. La app ofrece cambiar a una empresa ([empresas.md](empresas.md#administración-de-la-empresa-b38-a-b42)). |
| 404 | `NO_ENCONTRADO` | La ruta o el recurso no existe (o pertenece a otra empresa: el backend no distingue los dos casos). |
| 404 | `CODIGO_INVALIDO` | El código de invitación no existe ([empresas.md](empresas.md)). |
| 400 | `CODIGO_INCORRECTO` | El código de 6 dígitos del correo no es el correcto. Trae `campos.codigo` y cuenta un intento ([códigos por correo](#códigos-por-correo-b27-b28-y-b29)). |
| 409 | `CORREO_EN_USO` | Registro (o `PATCH /auth/email`) con un correo que ya tiene cuenta. |
| 409 | `CORREO_YA_VERIFICADO` | `PATCH /auth/email` con el correo ya verificado. |
| 409 | `RUC_EN_USO` | Ya hay una empresa con ese RUC. Trae `campos.ruc`. |
| 409 | `USUARIO_EN_USO` | Otra persona ya tiene ese @usuario (onboarding). Trae `campos.nombreUsuario`. |
| 409 | `YA_ES_MIEMBRO` | El código es de una empresa donde la persona ya es miembro activo. |
| 409 | `SOLICITUD_EXISTENTE` | Ya hay una solicitud en espera para esa empresa. |
| 409 | `ULTIMO_ADMINISTRADOR` | Se intentó quitar el rol, suspender o quitar al último Administrador activo de la empresa ([empresas.md](empresas.md#regla-del-último-administrador)). |
| 409 | `SOLICITUD_NO_PENDIENTE` | El administrador intentó aprobar o rechazar una solicitud que ya se decidió o que la persona canceló. La app refresca la lista. |
| 422 | `TERMINOS_REQUERIDOS` | `POST /auth/google` con un correo sin cuenta y sin `aceptaTerminos`. La app muestra los Términos y repite con `aceptaTerminos: true`. |
| 413 | `ARCHIVO_MUY_GRANDE` | La foto de perfil pesa más de 5 MB ([usuarios.md](usuarios.md#post-usersmeavatar)). |
| 410 | `CODIGO_VENCIDO` | El código **de invitación** venció, se revocó o ya no tiene usos. |
| 410 | `CODIGO_EXPIRADO` | El código **del correo** venció, ya se usó o nunca se pidió. La app ofrece pedir otro. |
| 4xx | `SOLICITUD_INVALIDA` | Cualquier otro error 4xx sin código propio, por ejemplo un **cuerpo que no es JSON válido** (400), 405 o 415. Lleva `campos: null`: `VALIDACION` se usa solo cuando hay campos que marcar. La app muestra el mensaje genérico. |
| 429 | `DEMASIADOS_INTENTOS` | Se superó el límite de peticiones. La respuesta trae la cabecera `Retry-After` en segundos. También: 5 intentos fallidos con un código del correo (sin `Retry-After`: hay que pedir otro código). |
| 429 | `ESPERA_REENVIO` | Se pidió otro código del correo antes de 45 s, o ya van 5 en la hora. Trae `Retry-After` en segundos. |
| 503 | `GOOGLE_NO_DISPONIBLE` | `POST /auth/google` cuando el servidor no tiene `GOOGLE_CLIENT_ID` o no pudo consultar a Google. La app ofrece entrar con el correo. |
| 500 | `ERROR_INTERNO` | Error no esperado. El mensaje es genérico y no trae detalles del servidor. |

## Objeto usuario

`register`, `login`, `refresh` y `me` devuelven **exactamente el mismo** objeto
`usuario`. Así la app tiene todo lo que necesita para decidir la primera
pantalla (verificar correo, onboarding o inicio) sin hacer una segunda petición.

```json
{
  "id": "8f1c2d7a-3b4e-4f6a-9c1d-2e3f4a5b6c7d",
  "nombre": "Andrea Ruiz Mora",
  "nombreVisible": null,
  "nombreUsuario": null,
  "correo": "andrea.ruiz@ejemplo.com",
  "correoVerificado": false,
  "onboardingCompleto": false,
  "fotoUrl": null,
  "creadoEn": "2026-11-17T14:05:00.000Z"
}
```

| Campo | Significado |
|---|---|
| `nombre` | Nombres y apellidos, como se escribieron al registrarse. |
| `nombreVisible`, `nombreUsuario` | Se llenan en el onboarding (B34). Son `null` hasta entonces. |
| `correoVerificado` | `false` hasta verificar el correo con el código (B27). La app lo usa para mostrar "Revisa tu correo". |
| `onboardingCompleto` | `false` hasta terminar el paso 5/5. La app lo usa para decidir si muestra el onboarding. |
| `fotoUrl` | Foto de perfil, o `null` para mostrar las iniciales. Mientras el almacenamiento sea local es **relativa a la API** (`/archivos/avatares/...`); con R2 será absoluta. La app la resuelve con `new URL(fotoUrl, URL_API)`, que sirve para las dos ([usuarios.md](usuarios.md#foto-de-perfil)). |
| `creadoEn` | Fecha de registro. |

## Respuesta de sesión

`register`, `login` y `refresh` devuelven el mismo objeto:

```json
{
  "tokenAcceso": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOi...",
  "tokenRefresco": "q8Zr3V1m0pXo6s2b9TyK4uNcW7aL5eHdFgJiQkRtYvU",
  "venceEn": 900,
  "usuario": {
    "id": "8f1c2d7a-3b4e-4f6a-9c1d-2e3f4a5b6c7d",
    "nombre": "Andrea Ruiz Mora",
    "nombreVisible": null,
    "nombreUsuario": null,
    "correo": "andrea.ruiz@ejemplo.com",
    "correoVerificado": false,
    "onboardingCompleto": false,
    "fotoUrl": null,
    "creadoEn": "2026-11-17T14:05:00.000Z"
  }
}
```

- `usuario` es el [objeto usuario](#objeto-usuario) completo.
- `venceEn` son los segundos de vida del `tokenAcceso`. Como la app guarda la
  respuesta tal cual, no necesita decodificar el JWT para el primer cálculo.
- La lista de empresas no va aquí: está en `GET /auth/me`, que la app pide
  cuando la necesita (semana 2).

---

## POST /auth/register

Crea la cuenta con correo y contraseña, guarda la aceptación de los términos y
de la política de privacidad, y abre la primera sesión. Así la persona entra
directo a "Revisa tu correo" sin volver a escribir la contraseña.

**Protegida:** no. **Límite:** 5 por hora por IP.

### Petición

```http
POST /auth/register
Content-Type: application/json
X-Dispositivo: android
X-Version-App: 1.0.0
```

```json
{
  "nombre": "Andrea Ruiz Mora",
  "correo": "andrea.ruiz@ejemplo.com",
  "contrasena": "Lunes.Claro.2026",
  "aceptaTerminos": true
}
```

| Campo | Tipo | Reglas |
|---|---|---|
| `nombre` | texto | Nombres y apellidos. Se recorta. De 3 a 80 caracteres. |
| `correo` | texto | Correo válido. Se recorta y pasa a minúsculas. Único. |
| `contrasena` | texto | De 8 a 72 caracteres. Se guarda con argon2 y nunca se devuelve ni se registra en logs. |
| `aceptaTerminos` | booleano | Debe ser `true`. |

Al aceptar, el backend guarda en `aceptaciones_legales` una fila por documento
(términos y privacidad) con la **versión vigente que conoce el servidor**, la
fecha y la IP. La app no envía versiones: así nadie puede declarar que aceptó
una versión distinta.

### Respuestas

**201 Created**: la [respuesta de sesión](#respuesta-de-sesión), con
`correoVerificado: false` y `tid` nulo dentro del token. Además **envía al
correo el código de 6 dígitos** para verificarlo
([B27](#códigos-por-correo-b27-b28-y-b29)). Si el correo no sale, la cuenta
igual queda creada: la persona pide otro desde "Revisa tu correo".

**400 VALIDACION**

```json
{
  "codigo": "VALIDACION",
  "mensaje": "Revisa los datos marcados.",
  "campos": {
    "aceptaTerminos": "Debes aceptar los Términos y la Política para continuar"
  }
}
```

**409 CORREO_EN_USO**

```json
{
  "codigo": "CORREO_EN_USO",
  "mensaje": "Ya existe una cuenta con este correo. Inicia sesión o recupera tu contraseña.",
  "campos": null
}
```

---

## POST /auth/login

Valida correo y contraseña, crea una fila en `sesiones` y devuelve los tokens.

**Protegida:** no. **Límite:** 10 por 15 minutos por IP y correo.

### Petición

```http
POST /auth/login
Content-Type: application/json
X-Dispositivo: android
X-Version-App: 1.0.0
```

```json
{
  "correo": "andrea.ruiz@ejemplo.com",
  "contrasena": "Lunes.Claro.2026"
}
```

### Respuestas

**200 OK**: la [respuesta de sesión](#respuesta-de-sesión). El login recupera
la **última empresa** en la que trabajó la persona (la última que creó, eligió
con `switch-tenant` o a la que entró con un código), solo si su membresía
sigue **activa**. Si no hay ninguna, el `tid` del token es `null` y la app
lleva a "Elige tu espacio".

**401 CREDENCIALES_INVALIDAS**

```json
{
  "codigo": "CREDENCIALES_INVALIDAS",
  "mensaje": "El correo o la contraseña no son correctos.",
  "campos": null
}
```

También sale `401 CREDENCIALES_INVALIDAS` si la cuenta solo entra con Google
(no tiene contraseña), para no revelar cómo se registró.

**403 USUARIO_INACTIVO**

```json
{
  "codigo": "USUARIO_INACTIVO",
  "mensaje": "Tu cuenta está suspendida. Escríbenos si crees que es un error.",
  "campos": null
}
```

Un correo **sin verificar sí puede iniciar sesión** en la beta. La app usa
`correoVerificado` para mostrar "Revisa tu correo".

---

## POST /auth/google (B32)

"Continuar con Google" en "Bienvenido de nuevo" y "Crea tu cuenta". La app
abre el selector de cuentas de Google, recibe un **idToken** y lo manda aquí.
La app nunca decide quién es la persona: el backend verifica el idToken con
`google-auth-library` (firma con las llaves de Google, vencimiento, emisor
`accounts.google.com` y que el destinatario sea **nuestro ID de cliente web**,
`GOOGLE_CLIENT_ID`), y exige que Google marque el correo como verificado.

**Protegida:** no. **Límite:** el global por IP.

### Petición

```json
{
  "idToken": "eyJhbGciOiJSUzI1NiIs...",
  "aceptaTerminos": true
}
```

| Campo | Obligatorio | Detalle |
|---|---|---|
| `idToken` | sí | El que entrega Google a la app (hasta 4096 caracteres). |
| `aceptaTerminos` | solo si no hay cuenta con ese correo | `true`. Igual que en `register`, la versión la guarda el servidor. |

### Qué hace

1. Busca la identidad de Google por su id (`sub`) en `identidades_externas`.
   Si existe, entra a esa cuenta (aunque el correo de Google haya cambiado).
2. Si no, busca una cuenta con ese **correo** y le vincula Google:
   - **Correo ya verificado:** solo vincula. La contraseña y las sesiones
     siguen como estaban.
   - **Correo sin verificar:** Google acaba de probar que el correo es de quien
     entra, y la contraseña pudo ponerla otra persona que registró ese correo
     antes que su dueño. Se marca el correo como verificado, **se borra la
     contraseña y se cierran todas las sesiones** de la cuenta. Si la
     contraseña era del dueño, la recupera con "¿Olvidaste tu contraseña?".
3. Si no hay cuenta: con `aceptaTerminos: true` la crea **sin contraseña** y
   con el correo verificado (no se envía código), con el nombre de Google;
   sin `aceptaTerminos` responde `422 TERMINOS_REQUERIDOS` sin crear nada.
4. Abre la sesión **igual que el login** (incluida la última empresa).

En la bitácora: `auth.registro` y `auth.login` con `detalle.metodo: "google"`,
y `auth.google_vinculado` (con `detalle.correoSinVerificar`) al vincular.

### Respuestas

**200 OK**: la [respuesta de sesión](#respuesta-de-sesión), con
`correoVerificado: true`. Una cuenta nueva llega con `tid: null` y
`onboardingCompleto: false`, igual que después de `register`.

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Falta `idToken`, `aceptaTerminos` no es `true` o sobra un campo. |
| 401 | `GOOGLE_TOKEN_INVALIDO` | Google no confirma el idToken. |
| 403 | `GOOGLE_CORREO_NO_VERIFICADO` | El correo de la cuenta de Google no está verificado. |
| 403 | `USUARIO_INACTIVO` | La cuenta está suspendida (queda `auth.login_fallido` con `metodo: "google"`). |
| 422 | `TERMINOS_REQUERIDOS` | No hay cuenta con ese correo y falta `aceptaTerminos`. |
| 503 | `GOOGLE_NO_DISPONIBLE` | El servidor no tiene `GOOGLE_CLIENT_ID` o no pudo consultar a Google. |

---

## POST /auth/refresh

Entrega un par nuevo de tokens y marca el refresh anterior como usado.

**Protegida:** no (el refresh es la credencial). **Límite:** 30 por minuto por IP.

### Petición

```http
POST /auth/refresh
Content-Type: application/json
X-Dispositivo: android
X-Version-App: 1.0.0
```

```json
{
  "tokenRefresco": "q8Zr3V1m0pXo6s2b9TyK4uNcW7aL5eHdFgJiQkRtYvU"
}
```

### Respuestas

**200 OK**: la [respuesta de sesión](#respuesta-de-sesión), con un
`tokenRefresco` **nuevo**. La app debe reemplazar el guardado en
`expo-secure-store` antes de usarlo. El `tid` del token nuevo es el de la
sesión, **solo si la membresía en esa empresa sigue activa**. Si a la persona la
suspendieron o la sacaron, el token nuevo sale con `tid: null` y `/auth/me`
devuelve `empresaActivaId: null`.

**401 REFRESCO_INVALIDO**: el token no existe o venció.

```json
{
  "codigo": "REFRESCO_INVALIDO",
  "mensaje": "Tu sesión expiró. Vuelve a iniciar sesión.",
  "campos": null
}
```

**401 SESION_REVOCADA**: la sesión fue cerrada, o se reutilizó un refresh
viejo. En ese caso también se cerraron las demás sesiones de la persona.

```json
{
  "codigo": "SESION_REVOCADA",
  "mensaje": "Tu sesión se cerró por seguridad. Vuelve a iniciar sesión.",
  "campos": null
}
```

---

## POST /auth/switch-tenant

Cambia la empresa activa de la sesión (B45, "Elige tu espacio"). Entrega un
par nuevo cuyo token trae el `tid` de esa empresa, en la **misma sesión**
(mismo `sid`).

**Protegida:** sí. No exige `tid`: sirve también para elegir la primera.

### Petición

```http
POST /auth/switch-tenant
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json
```

```json
{ "empresaId": "3c1d0e5f-7a8b-4c9d-8e1f-2a3b4c5d6e7f" }
```

### Respuestas

**200 OK**: la [respuesta de sesión](#respuesta-de-sesión), con el `tid` de
la empresa elegida.
- El `tokenRefresco` anterior **se revoca**: si se vuelve a enviar, responde
  `401 SESION_REVOCADA` (y nada más; no cierra las demás sesiones). Por eso la
  app no debe enviarlo a la vez que un refresh (punto 3 de
  [Rotación y robo](#rotación-y-robo-del-refresh-token)).
- El token de acceso anterior sigue siendo válido hasta que vence (15 min),
  con la empresa anterior. La app lo reemplaza enseguida y vacía su caché.
- Queda guardada como la última empresa: el próximo login entra directo aquí.

**400 VALIDACION**: falta `empresaId` o no es un id válido.

**403 SIN_ACCESO_EMPRESA**: la persona no tiene una membresía **activa** en
esa empresa (es ajena, la solicitud sigue en espera, la suspendieron, la
rechazaron o la canceló). La sesión no cambia.

**401** como el resto de rutas protegidas.

### Lista de empresas

No hay `GET /me/tenants`: `GET /auth/me` ya devuelve `empresas` (activas y
en espera, con su rol) y `empresaActivaId`, que es lo que necesitan "Elige tu
espacio" y "Mis empresas".

---

## POST /auth/logout

Revoca la sesión actual (la del `sid` del token). Las demás sesiones de la
persona siguen abiertas. Para cerrarlas está
[`POST /auth/logout-others`](#post-authlogout-others-b30).

**Protegida:** sí, pero **acepta un `tokenAcceso` vencido** siempre que su
firma sea válida (HS256) y su contenido tenga la forma esperada. Así la app
puede cerrar sesión aunque el token haya vencido hace horas, sin tener que
renovarlo antes: igual se revocan la sesión y su `tokenRefresco`. Las demás
rutas protegidas siguen respondiendo `401 TOKEN_EXPIRADO` con un token vencido.

### Petición

```http
POST /auth/logout
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
X-Dispositivo: android
X-Version-App: 1.0.0
```

Sin cuerpo.

### Respuestas

**204 No Content**: sesión cerrada (se revoca la familia completa del `sid`,
así ningún refresh de esa sesión vuelve a servir). También se desactivan los
tokens push de esa sesión: el teléfono deja de recibir avisos de la cuenta
aunque la app no alcance a llamar a `DELETE /users/me/push-tokens`. Es idempotente: si la
sesión ya estaba revocada, la cuenta está suspendida o el token de acceso
venció, también responde 204.

**401 NO_AUTENTICADO o TOKEN_INVALIDO**: el token falta, tiene una firma que
no es válida o está mal formado. Nunca responde `TOKEN_EXPIRADO`. En ese caso la app borra la sesión local igual: para la
persona el resultado es el mismo.

---

## POST /auth/logout-others (B30)

"Cerrar sesión en otros dispositivos" (pantalla Seguridad). Revoca **todas
las sesiones de la persona menos la actual** (la del `sid` del token), en
todas sus empresas. La actual sigue abierta, con su empresa activa.

**Protegida:** sí, con un token de acceso vigente (a diferencia de `logout`,
no acepta uno vencido: la app renueva antes). Sin cuerpo.

```http
POST /auth/logout-others
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

**200 OK**

```json
{ "sesionesCerradas": 2 }
```

- `sesionesCerradas`: cuántas sesiones **abiertas** se cerraron. Una sesión
  renovada muchas veces cuenta una vez, y las que ya habían vencido no
  cuentan. La app puede mostrar "Cerramos 2 sesiones" o, con `0`, "No había
  otras sesiones abiertas".
- Se puede repetir: la segunda vez responde `{ "sesionesCerradas": 0 }`.
- En los otros teléfonos, el siguiente uso del token o del refresh responde
  `401 SESION_REVOCADA` y la app vuelve al login.
- Los tokens push de las otras sesiones se desactivan: esos teléfonos dejan
  de recibir avisos de la cuenta ([usuarios.md](usuarios.md#tokens-push)).
- Queda en la bitácora (`auth.cerrar_otras_sesiones`, sin empresa).

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO`, `TOKEN_INVALIDO`, `TOKEN_EXPIRADO` o `SESION_REVOCADA` | Sin token, token vencido, o esta sesión ya fue cerrada (por ejemplo, desde otro teléfono). |
| 403 | `USUARIO_INACTIVO` | La cuenta está suspendida. |

---

## GET /auth/me

Devuelve los datos de la persona y sus empresas. La app lo llama al volver del
segundo plano y cuando necesita la lista de empresas. También sirve para
comprobar que la sesión sigue vigente. Al abrir la app no hace falta: el
refresh ya trae el [objeto usuario](#objeto-usuario).

**Protegida:** sí. No exige `tid`: funciona antes de tener empresa.

### Petición

```http
GET /auth/me
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
X-Dispositivo: android
X-Version-App: 1.0.0
```

### Respuestas

**200 OK**

```json
{
  "usuario": {
    "id": "8f1c2d7a-3b4e-4f6a-9c1d-2e3f4a5b6c7d",
    "nombre": "Andrea Ruiz Mora",
    "nombreVisible": null,
    "nombreUsuario": null,
    "correo": "andrea.ruiz@ejemplo.com",
    "correoVerificado": false,
    "onboardingCompleto": false,
    "fotoUrl": null,
    "creadoEn": "2026-11-17T14:05:00.000Z"
  },
  "empresaActivaId": null,
  "empresas": []
}
```

Cuando existan empresas (semana 2), cada elemento de `empresas` tiene esta forma.
Solo aparecen las membresías `activa` y `en_espera`:

```json
{
  "id": "4c3b2a19-8d7e-4f6a-b5c4-d3e2f1a0b9c8",
  "nombre": "ACCONS S.A.S.",
  "tipo": "empresa",
  "rol": "Administrador",
  "estadoMembresia": "activa"
}
```

| Campo | Significado |
|---|---|
| `usuario` | El mismo [objeto usuario](#objeto-usuario) que devuelven `register`, `login` y `refresh`. |
| `empresaActivaId` | Igual al `tid` del token. |
| `tipo` | `empresa` o `personal`. |
| `estadoMembresia` | `activa` o `en_espera`. |

**401 NO_AUTENTICADO, TOKEN_INVALIDO o TOKEN_EXPIRADO**: el token falta, no es
válido o venció. La app intenta un refresh.

**401 SESION_REVOCADA**: la sesión fue cerrada (logout, robo detectado o desde
otro dispositivo), aunque el token todavía no haya vencido. La app vuelve al
login sin intentar refresh.

**403 USUARIO_INACTIVO**: la cuenta se suspendió con la sesión abierta.

---

## Códigos por correo (B27, B28 y B29)

Reemplaza a la propuesta del frontend (`docs/api/codigos-borrador-frontend.md`
en la #35): mismas rutas, cuerpos y códigos de error. Diferencias anotadas
como **Cambio**.

### Reglas comunes

- Código de **6 dígitos** al azar. Se guarda como **HMAC** con el secreto del
  servidor, nunca en claro: con un hash simple, quien copiara la base
  probaría el millón de combinaciones en segundos.
- **Vence en 10 minutos.** **5 intentos** fallidos por código; el sexto
  responde `429 DEMASIADOS_INTENTOS` (hay que pedir otro).
- **Solo vale el último** código emitido: pedir otro (o cambiar el correo)
  deja sin efecto los anteriores.
- **Reenvío como mínimo cada 45 s** y, **Cambio:** como mucho **5 códigos por
  hora** por cuenta (o por correo, en la recuperación). Con 5 intentos cada
  uno, son 25 intentos por hora contra una cuenta: el millón de combinaciones
  llevaría años.
- El código se acepta con espacios al pegar (`123 456`). Con otro formato:
  `400 VALIDACION` en `campos.codigo`.
- Los correos ([B29](#correos-b29)) llevan solo el código, sin enlaces.

### POST /auth/verify-email (B27, privada)

Confirma el correo con el código que llegó al registrarse.

```json
{ "codigo": "123456" }
```

**200 OK** → `{ "usuario": UsuarioApi }` con `correoVerificado: true`.
Idempotente: si ya estaba verificado responde 200 sin mirar el código.

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `CODIGO_INCORRECTO` | No es el código. Trae `campos.codigo` y cuenta un intento. |
| 410 | `CODIGO_EXPIRADO` | Venció, ya se usó o no hay código. |
| 429 | `DEMASIADOS_INTENTOS` | 5 intentos fallidos con este código. |

### POST /auth/verify-email/resend (B27, privada)

Sin cuerpo. **204** y envía un código nuevo; el anterior deja de servir. Si el
correo ya está verificado: **204** sin enviar nada.

**429 ESPERA_REENVIO** con `Retry-After`: menos de 45 s desde el último, o 5
en la hora.

### PATCH /auth/email (B27, privada, "Cambiar correo")

Corrige un correo mal escrito **antes de verificarlo**.

```json
{ "correo": "nuevo@empresa.com" }
```

**200 OK** → `{ "usuario": UsuarioApi }` con el correo nuevo. Envía un código
a ese correo; el enviado al anterior deja de servir. El inicio de sesión pasa
a ser con el correo nuevo.

- A un correo **distinto** no espera los 45 s (quien se equivocó al
  escribirlo no tiene por qué), pero sí cuenta para el tope por hora.
  **Cambio:** al **mismo** correo cuenta como reenviar y respeta los 45 s.

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Correo mal escrito (`campos.correo`). |
| 409 | `CORREO_EN_USO` | Otra cuenta tiene ese correo (`campos.correo`). |
| 409 | `CORREO_YA_VERIFICADO` | Ya está verificado: no se cambia por aquí. |
| 429 | `ESPERA_REENVIO` | Ver arriba. Trae `Retry-After`. |

### POST /auth/password/forgot (B28, pública)

```json
{ "correo": "ana@empresa.com" }
```

**204 siempre** (si el correo está bien escrito), exista o no la cuenta.

- Registra un código pendiente **por la huella del correo** (un HMAC; no se
  guarda el correo) **exista o no la cuenta**, sin crear usuario. Solo si la
  cuenta existe se envía el correo, y **sin esperar** al proveedor: si no, la
  respuesta tardaría más justo cuando la cuenta existe.
- Pedido antes de 45 s, o pasado el tope de 5 por hora: **204 igual**, sin
  emitir otro código (un 429 diría que alguien lo pidió hace poco).
- Queda en la bitácora (`auth.olvide_contrasena`), sin el correo escrito.

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Correo mal escrito. |
| 429 | `DEMASIADOS_INTENTOS` | **Cambio:** más de 10 pedidos en 15 minutos desde la misma IP. Trae `Retry-After`. |

### POST /auth/password/reset (B28, pública)

```json
{ "correo": "ana@empresa.com", "codigo": "123456", "contrasena": "Nueva.Clave.2026" }
```

**204 No Content**: cambia la contraseña, **cierra todas las sesiones** de la
cuenta (también la de este teléfono, si tenía), desactiva todos sus tokens
push ([usuarios.md](usuarios.md#tokens-push)) y, **Cambio:** da el correo por
verificado (el código llegó a él). La app lleva a "Iniciar sesión".

**Con o sin cuenta, la misma respuesta** (mismo estado, código, mensaje,
`campos` y cabeceras):

| Situación | Con cuenta | Sin cuenta |
|---|---|---|
| Nunca se pidió código, ya se usó o venció | `410 CODIGO_EXPIRADO` | `410 CODIGO_EXPIRADO` |
| Código equivocado | `400 CODIGO_INCORRECTO`, cuenta el intento | `400 CODIGO_INCORRECTO`, cuenta el intento |
| Sin cuenta y el código "correcto" | — | `400 CODIGO_INCORRECTO`, cuenta el intento |
| Sexto intento (después de 5 fallidos) | `429 DEMASIADOS_INTENTOS` | `429 DEMASIADOS_INTENTOS` |

Por qué es igual: `forgot` deja un código pendiente en los dos casos, así que
`reset` siempre compara contra un HMAC guardado (en tiempo constante) y solo
al final mira si hay una cuenta. No hace falta un hash falso como en el login:
el código "falso" existe de verdad en la base.

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Contraseña (8 a 72 caracteres, como al registrarse) o código mal formado. |
| 429 | `DEMASIADOS_INTENTOS` | **Cambio:** también más de 30 intentos en 15 minutos desde la misma IP (con `Retry-After`). |

### Correos (B29)

| Correo | Cuándo | Asunto |
|---|---|---|
| Verificación | Al registrarse, reenviar o cambiar el correo | `123456 es tu código de Leggal AI` |
| Recuperación | `forgot`, solo si la cuenta existe | `123456 es tu código para cambiar la contraseña` |

En español, en texto plano y HTML, con el código, su vigencia (10 minutos) y
qué hacer si no lo pidió. El nombre de la persona se escapa (no puede meter
HTML). Sin enlaces.

Cómo salen, según `CORREO_TRANSPORTE` (ver `backend/.env.example`):

| Valor | Qué hace |
|---|---|
| `smtp` | Los envía por SMTP con Nodemailer (`SMTP_HOST`, `SMTP_PUERTO`, `SMTP_USUARIO`, `SMTP_CLAVE`, `CORREO_REMITENTE`). Con Brevo: `smtp-relay.brevo.com:587`, con STARTTLS obligatorio. |
| `resend` | Los envía por la API de Resend (`RESEND_API_KEY`, `CORREO_REMITENTE`). |
| `consola` | No envía nada: el correo, con el código, sale en la consola del backend. Por defecto si no hay `RESEND_API_KEY`. **En producción el backend no arranca así** (tiene que ser `smtp` o `resend`). |
| `memoria` | Los guarda en memoria para las pruebas e2e. |

Si un correo no sale, la acción que lo pidió no falla (queda en el log, sin el
código).

## Flujo esperado en la app

```text
Abrir app ─► ¿hay tokenRefresco guardado?
              ├─ no ─► Login / Registro ─► guardar tokens y usuario ─► primera pantalla
              └─ sí ─► POST /auth/refresh
                        ├─ 200 ─► guardar el refresh nuevo y el usuario ─► primera pantalla
                        ├─ 401 ─► borrar sesión local ─► Login
                        └─ sin red, timeout, 5xx o 429 ─► conservar los tokens,
                                  mostrar "Sin conexión" y reintentar después

Cada petición ─► ¿faltan < 60 s para exp? ─► refresh primero (uno solo a la vez)
             ─► 401 NO_AUTENTICADO, TOKEN_INVALIDO o TOKEN_EXPIRADO ─► un refresh y un solo reintento
             ─► 401 SESION_REVOCADA o REFRESCO_INVALIDO ─► Login
```

La primera pantalla sale del [objeto usuario](#objeto-usuario):
`correoVerificado: false` lleva a "Revisa tu correo", `onboardingCompleto: false`
al onboarding y, si no, a Inicio.

### Cuándo se cierra la sesión por un fallo del refresh

**Solo un `401` de `/auth/refresh` cierra la sesión** y lleva al login. Cualquier
otro fallo es pasajero y no dice nada sobre si la sesión sigue siendo válida:

| Fallo de `/auth/refresh` | Qué hace la app |
|---|---|
| Sin red o timeout | Conserva los tokens y reintenta cuando vuelva la conexión. |
| `5xx` | Conserva los tokens y reintenta más tarde, esperando cada vez un poco más. |
| `429 DEMASIADOS_INTENTOS` | Conserva los tokens y espera los segundos de `Retry-After` antes de reintentar. |
| `401` (`REFRESCO_INVALIDO` o `SESION_REVOCADA`) | Borra la sesión local y lleva al login. |

Borrar los tokens por un error de red dejaría a la persona fuera de la app solo
por pasar por una zona sin señal.

## Pendiente de confirmar en la revisión

- **Nombre:** el plan habla de "nombres y apellidos" por separado, pero el
  formulario "Crea tu cuenta" (F08) tiene un solo campo. El contrato usa un solo
  `nombre` para no cambiar el formulario. Si se quieren separados, hay que
  cambiar F08 y este contrato antes de B05.
- **`CORREO_EN_USO`:** responder 409 deja saber si un correo tiene cuenta. Se
  acepta por facilidad de uso, y el límite de 5 registros por hora por IP reduce
  el riesgo. Revisarlo en B48 (OWASP ASVS).
- **Límites:** los números de cada ruta son una propuesta inicial para B12.
- **Ventana de gracia del refresh (B07):** decidida e implementada en B07: 30 segundos
  dentro de la misma familia, sin exigir el mismo dispositivo (ver el punto 4
  de [Rotación y robo](#rotación-y-robo-del-refresh-token)). Se configura con
  `REFRESCO_GRACIA_SEGUNDOS`.
