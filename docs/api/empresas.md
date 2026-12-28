# Contrato de la API: empresas, códigos y onboarding (B33, B34, B35, B38 a B42)

> Responsable backend: Joel · Lo usa el frontend en F30 y F31 (onboarding), F33
> ("Conéctate a tu empresa"), F35, F36 y F37 ("Administrar empresa", "Miembros
> y roles" y "Solicitudes de acceso") y F38 ("Elige tu espacio").
>
> Reemplaza a los borradores del frontend para estas rutas
> ([`empresas-borrador-frontend.md`](empresas-borrador-frontend.md) y
> [`onboarding-borrador-frontend.md`](onboarding-borrador-frontend.md)), con
> las diferencias marcadas como **Cambio** abajo. El cambio de empresa
> (`POST /auth/switch-tenant`, B45) está en [`auth.md`](auth.md#post-authswitch-tenant).

Todas son rutas **protegidas** (`Authorization: Bearer <tokenAcceso>`). Las de
la persona **no exigen `tid`** y funcionan antes de tener empresa; las de
[administración](#administración-de-la-empresa-b38-a-b42) (B38 a B42) sí. Los
errores siguen el [formato estándar](auth.md#formato-de-error-estándar); con
el token, además, los `401` y el `403 USUARIO_INACTIVO` de siempre. Un campo de
más en el cuerpo (por ejemplo `tenantId`) responde `400 VALIDACION`.

## Tipos

```ts
EmpresaResumen  = { id: uuid, nombre: string, verificada: boolean }
RolAsignado     = { codigo: string | null, nombre: string }   // codigo: "abogado", ...; null si es un rol creado por la empresa
SolicitudAcceso = { id: uuid,
                    estado: "en_espera" | "aprobada" | "rechazada" | "cancelada",
                    empresa: EmpresaResumen, rol: RolAsignado,
                    creadaEn: ISO 8601 }
```

- `verificada`: RUC confirmado contra el SRI desde el backend. **Por ahora
  siempre `false`**: esa verificación llega después.
- **Cambio:** `SolicitudAcceso` **no trae `codigo`**. El código se guarda solo
  como huella (HMAC), así que el servidor no lo puede devolver. La app no lo
  muestra.
- **Cambio:** `RolAsignado.codigo` puede ser `null` (roles que cree la empresa
  más adelante).

## Membresías: estados

Una persona tiene **una sola membresía por empresa**. Su estado:

| Estado | Qué significa | Cómo se llega |
|---|---|---|
| `en_espera` | Pidió entrar y espera aprobación | Canje de un código que pide aprobación |
| `activa` | Es miembro | Creó la empresa, código con acceso inmediato o [aprobación (B40)](#post-join-requestsidapprove) |
| `rechazada` | El administrador la rechazó | [B40](#post-join-requestsidreject) |
| `suspendida` | El administrador la suspendió | [B41](#post-membersidsuspend) (y la reactiva) |
| `cancelada` | La persona retiró su solicitud | `DELETE /join-requests/me/:id` |

- Desde `rechazada` o `cancelada` **se puede volver a pedir** con un código: se
  reutiliza la misma membresía, que vuelve a `en_espera` (y al final de la cola
  de solicitudes).
- Desde `suspendida`, un código **no** sirve para volver a entrar:
  `403 SIN_ACCESO_EMPRESA`.
- `GET /auth/me` solo muestra `activa` y `en_espera`.

---

## POST /tenants (B35)

Crea una empresa o el espacio personal y devuelve la **sesión ya dentro** de
ella: el token nuevo trae su `tid`, en la misma sesión (mismo `sid`). El
`tokenRefresco` anterior se revoca, como en
[`switch-tenant`](auth.md#post-authswitch-tenant).

### Empresa

```json
{ "tipo": "empresa", "razonSocial": "Estudio Ruiz", "ruc": "1790012345001", "tamanoEquipo": "1-5" }
```

| Campo | Reglas |
|---|---|
| `razonSocial` | 3 a 120 caracteres, con al menos una letra o número. Se recorta. |
| `ruc` | Las **mismas reglas que la app** (no se confía solo en ella): 13 dígitos; provincia 01–24 o 30; tercer dígito 0–6 o 9; persona natural (0–5) con cédula válida (módulo 10); sociedades y públicas sin dígito verificador; establecimiento distinto de 000. |
| `tamanoEquipo` | `1-5`, `6-20`, `21-50` o `50+`. |

Quien la crea queda como **Administrador** (membresía `activa`, origen
`creador`). La empresa recibe los cinco roles base con su matriz
([`permisos.md`](permisos.md)).

### Espacio personal

```json
{ "tipo": "personal" }
```

**Idempotente:** cada persona tiene uno solo. Si ya existe, responde **200**
con el mismo espacio (también si llegan dos pedidos a la vez). Solo cuenta el
que creó la persona, nunca el de otra. Se llama
"Espacio personal" y la persona es su Administrador.

### Respuestas

**201 Created** (o **200** si el espacio personal ya existía): la
[respuesta de sesión](auth.md#respuesta-de-sesión) **más** la empresa:

```json
{
  "tokenAcceso": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "tokenRefresco": "Yk3mQ9...",
  "venceEn": 900,
  "usuario": { "id": "8f1c2d7a-...", "nombre": "Andrea Ruiz Mora", "...": "..." },
  "empresa": { "id": "3c1d0e5f-...", "nombre": "Estudio Ruiz", "verificada": false, "tipo": "empresa" }
}
```

**400 VALIDACION** con `campos` (`razonSocial`, `ruc`, `tamanoEquipo`).

**409 RUC_EN_USO** con `campos.ruc`: ya hay una empresa con ese RUC.

---

## Códigos de invitación (B39)

El código tiene 6 letras o números y se muestra con guion (`ACC-7K2`). Se
acepta con o sin guion, en mayúsculas o minúsculas. Los genera el
administrador ([B38](#códigos-de-la-empresa-b38)). El **espacio personal** es
de una sola persona: no puede generarlos (`403 ESPACIO_PERSONAL`) y, si
existiera alguno, no sirve (`404 CODIGO_INVALIDO`).

**Límite:** 5 intentos por hora por persona, **sumando** vista previa y canje,
aunque fallen. El sexto responde **429 DEMASIADOS_INTENTOS** con la cabecera
`Retry-After` (segundos hasta que se libera un intento). La app no reintenta
sola estas rutas.

### POST /invitations/preview

Muestra qué hay detrás del código **sin canjearlo**.

```json
{ "codigo": "ACC-7K2" }
```

**200 OK**

```json
{
  "empresa": { "id": "3c1d0e5f-...", "nombre": "ACCONS S.A.S.", "verificada": false },
  "rol": { "codigo": "abogado", "nombre": "Abogado/a" },
  "requiereAprobacion": true
}
```

Errores (en este orden):

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | El código no tiene 6 letras o números. |
| 429 | `DEMASIADOS_INTENTOS` | Sexto intento de la hora. |
| 404 | `CODIGO_INVALIDO` | No existe. |
| 410 | `CODIGO_VENCIDO` | Venció, se revocó o ya no tiene usos. |
| 409 | `YA_ES_MIEMBRO` | Ya es miembro activo de esa empresa. |
| 409 | `SOLICITUD_EXISTENTE` | **Cambio:** ya tiene una solicitud en espera (se avisa desde la vista previa). |
| 403 | `SIN_ACCESO_EMPRESA` | Su membresía en esa empresa está suspendida. |

### POST /invitations/redeem

Canjea el código. Mismo cuerpo y mismos errores que la vista previa.

**201 Created**

```json
{
  "solicitud": {
    "id": "b2a4c6e8-...",
    "estado": "en_espera",
    "empresa": { "id": "3c1d0e5f-...", "nombre": "ACCONS S.A.S.", "verificada": false },
    "rol": { "codigo": "abogado", "nombre": "Abogado/a" },
    "creadaEn": "2026-11-29T15:04:05.000Z"
  },
  "sesion": null
}
```

- **Si la empresa pide aprobación:** `estado: "en_espera"` y `sesion: null`.
  La app muestra "Solicitud enviada".
- **Si no la pide (acceso inmediato):** `estado: "aprobada"` y **`sesion`** es
  una [respuesta de sesión](auth.md#respuesta-de-sesión) nueva con el `tid` de
  la empresa (**Cambio:** responde el punto 4 del borrador). La app la guarda
  como la de `POST /tenants`.
- Cada canje gasta un uso del código. Si dos personas canjean el último uso a
  la vez, solo una lo consigue; la otra recibe `410 CODIGO_VENCIDO`.

### GET /join-requests/me

Las solicitudes de la persona (membresías que nacieron de un código), la más
nueva primero. "Solicitud enviada" la consulta cada 30 s.

**200 OK** → `{ "solicitudes": SolicitudAcceso[] }`

Un miembro suspendido aparece como `aprobada`: la solicitud sí se aprobó.

### DELETE /join-requests/me/:id

Cancela una solicitud **en espera**.

**204 No Content**, también si ya no estaba en espera (idempotente). Una
membresía ya aprobada **nunca** se toca por aquí. Después se puede volver a
pedir con un código.

**404 NO_ENCONTRADO**: no existe, es de otra persona o el id no es válido.

---

## Administración de la empresa (B38 a B42)

Rutas de la **empresa activa**: la empresa sale siempre del `tid` del token,
nunca del cuerpo ni de la URL. Piden el permiso **Administración** de
"Permisos por rol" ([`permisos.md`](permisos.md)): nivel `ver` para las
listas y `editar` para todo lo demás. De los roles base solo lo tiene el
**Administrador**.

Antes de cada ruta se revisa, en este orden (se detiene en el primer fallo):

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO`, `TOKEN_INVALIDO`, `TOKEN_EXPIRADO`, `SESION_REVOCADA` | Lo de siempre |
| 403 | `USUARIO_INACTIVO` | Cuenta suspendida |
| 403 | `EMPRESA_NO_ELEGIDA` | El token no trae `tid`: llevar a "Elige tu espacio" |
| 403 | `SIN_ACCESO_EMPRESA` | Su membresía en la empresa del token no está activa |
| 403 | `SIN_PERMISO` | Su rol no tiene Administración |
| 403 | `ESPACIO_PERSONAL` | **Nuevo.** El `tid` es el espacio personal: no tiene códigos, solicitudes, miembros ni datos que administrar, aunque la persona sea su Administrador |

Un `:id` mal formado, inexistente o de **otra empresa** responde el mismo
`404 NO_ENCONTRADO`: no se distingue para no revelar ids ajenos.

Cada acción queda en la **bitácora** (`auditoria`) con quién la hizo, la
empresa, la IP y el [dispositivo](auth.md#objeto-dispositivo) (en
`detalle.dispositivo`): `invitacion.crear`, `invitacion.revocar`,
`membresia.aprobar` (con `enLote` y el rol final), `membresia.rechazar`,
`membresia.cambiar_rol`, `membresia.suspender`, `membresia.reactivar`,
`membresia.quitar` y `empresa.actualizar` (con `antes` y `despues`). Una
acción que no cambia nada no deja fila. Nunca se guarda el código en claro ni
su huella. La lista completa y cómo leerla (`GET /audit`) están en
[`auditoria.md`](auditoria.md). La matriz de permisos de cada rol (B44) está
en [`permisos.md`](permisos.md#permisos-por-rol-b44).

### Tipos

```ts
RolEmpresa       = { id: uuid, codigo: string | null, nombre: string }   // RolAsignado + id
CodigoInvitacion = { id: uuid, rol: RolEmpresa, requiereAprobacion: boolean,
                     usosMaximos: number | null,   // null = sin límite
                     usos: number,
                     venceEn: ISO 8601 | null,     // null = no vence
                     estado: "vigente" | "revocado" | "vencido" | "agotado",
                     revocadoEn: ISO 8601 | null,
                     creadoPor: { id: uuid, nombre: string } | null,
                     creadoEn: ISO 8601 }
SolicitudEmpresa = { id: uuid,                     // id de la membresía
                     estado: "en_espera" | "aprobada" | "rechazada",
                     solicitante: { id: uuid, nombre: string,
                                    nombreUsuario: string | null, correo: string },
                     rol: RolEmpresa,              // el que pidió (o el que recibió al aprobar)
                     origen: "codigo" | "dominio" | "creador",   // por ahora siempre "codigo"
                     creadaEn: ISO 8601 }
```

`estado` de un código: `revocado` manda sobre los demás; luego `vencido`
(`venceEn` ya pasó) y `agotado` (`usos` llegó a `usosMaximos`). Solo un
código `vigente` se puede canjear.

### Códigos de la empresa (B38)

#### POST /invitations

Genera un código. Permiso: Administración `editar`.

```json
{ "rolId": "5b0c...", "requiereAprobacion": true, "usosMaximos": 10, "venceEn": "2026-12-31T23:59:59-05:00" }
```

| Campo | Reglas |
|---|---|
| `rolId` | **Obligatorio.** Un rol de la **misma empresa**: es el rol con el que entra quien use el código (el administrador puede cambiarlo al aprobar). Uno de otra empresa o inexistente responde `400 VALIDACION` en `campos.rolId`. |
| `requiereAprobacion` | Opcional, por defecto `true`. Con `false` quien lo canjea entra en el momento (acceso inmediato). |
| `usosMaximos` | Opcional. Entero de 1 a 1000, o `null`/ausente = sin límite. |
| `venceEn` | Opcional. Fecha y hora ISO 8601 **con zona horaria** y en el futuro, o `null`/ausente = no vence. |

**201 Created** → `{ "invitacion": CodigoInvitacion & { codigo: "ACC-7K2" } }`

```json
{
  "invitacion": {
    "id": "a7e2...", "codigo": "ACC-7K2",
    "rol": { "id": "5b0c...", "codigo": "abogado", "nombre": "Abogado/a" },
    "requiereAprobacion": true, "usosMaximos": 10, "usos": 0,
    "venceEn": "2027-01-01T04:59:59.000Z", "estado": "vigente", "revocadoEn": null,
    "creadoPor": { "id": "8f1c...", "nombre": "Andrea Ruiz Mora" },
    "creadoEn": "2026-11-29T15:04:05.000Z"
  }
}
```

- **`codigo` solo viene en esta respuesta.** El servidor guarda su huella
  (HMAC) y no lo puede volver a mostrar: la app lo enseña y ofrece copiarlo o
  compartirlo en ese momento. Si se pierde, se genera otro (y se revoca el
  anterior si hace falta).
- El código usa letras y números sin los que se confunden al copiarlos a mano
  (sin `0`, `O`, `1`, `I` ni `L`).

**400 VALIDACION** con `campos` (`rolId`, `usosMaximos`, `venceEn`, o un campo
de más como `tenantId`).

#### GET /invitations

Los códigos de la empresa, **el más nuevo primero**. Permiso:
Administración `ver`.

**200 OK** → `{ "invitaciones": CodigoInvitacion[] }` (sin `codigo`).

#### POST /invitations/:id/revoke

Revoca un código: deja de servir para canjes nuevos (`410 CODIGO_VENCIDO`).
Permiso: Administración `editar`. Sin cuerpo.

**200 OK** → `{ "invitacion": CodigoInvitacion }` con `estado: "revocado"`.

- **Idempotente:** si ya estaba revocado responde igual, con la misma
  `revocadoEn`, y no deja otra fila en la bitácora.
- Las solicitudes que ya llegaron con ese código **siguen pendientes**: revocar
  no decide sobre ellas.

**404 NO_ENCONTRADO**: no existe o es de otra empresa.

### Solicitudes de acceso (B40)

Una solicitud es una membresía `en_espera`. Al decidirla, la persona ve el
nuevo estado en [`GET /join-requests/me`](#get-join-requestsme) (la app lo
consulta cada 30 s). Si se aprueba, **entra con
[`POST /auth/switch-tenant`](auth.md#post-authswitch-tenant)** (o en su
próximo login).

#### GET /join-requests

Las solicitudes **pendientes** de la empresa, **la más antigua primero**
(orden de llegada; quien vuelve a pedir va al final). Permiso: Administración
`ver`.

**200 OK** → `{ "solicitudes": SolicitudEmpresa[] }` (todas con
`estado: "en_espera"`).

#### POST /join-requests/:id/approve

Aprueba una solicitud. Permiso: Administración `editar`.

```json
{ "rolId": "5b0c..." }
```

- **Sin cuerpo** (o `{}`) entra con el rol del código que usó.
- Con `rolId` entra con ese rol, que tiene que ser de la misma empresa
  (si no, `400 VALIDACION` en `campos.rolId`).

**200 OK** → `{ "solicitud": SolicitudEmpresa }` con `estado: "aprobada"` y el
rol final. La membresía queda `activa`, con quién y cuándo la aprobó.

#### POST /join-requests/:id/reject

Rechaza una solicitud. Permiso: Administración `editar`. Sin cuerpo.

**200 OK** → `{ "solicitud": SolicitudEmpresa }` con `estado: "rechazada"`.
La membresía no se borra: la persona puede **volver a pedir** con un código
vigente y se reutiliza la misma (vuelve al final de la cola). Quién la rechazó
queda en la bitácora.

Al aprobar o rechazar (también con `approve-all`), quien pidió unirse recibe
un **aviso push** en sus teléfonos registrados, después de guardar la
decisión. Si el aviso falla, la respuesta no cambia
([usuarios.md](usuarios.md#avisos-que-se-envían)).

Errores de `approve` y `reject`:

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 404 | `NO_ENCONTRADO` | No existe, es de otra empresa o es la membresía de quien creó la empresa. |
| 409 | `SOLICITUD_NO_PENDIENTE` | **Nuevo.** Ya no está en espera: otro administrador la decidió o la persona la canceló. La app refresca la lista. |

#### POST /join-requests/approve-all

"Aprobar todas". Permiso: Administración `editar`. Sin cuerpo.

**200 OK** → `{ "solicitudes": SolicitudEmpresa[] }` con las que se aprobaron
(cada una con el rol de su código), la más antigua primero.

- Todo en **una transacción**: o se aprueban todas, o ninguna.
- Solo cuenta las que siguen en espera en ese instante. Sin pendientes
  responde `{ "solicitudes": [] }` (no es un error).

### Miembros (B41)

Un miembro es una membresía `activa` o `suspendida`. Las demás (`en_espera`,
`rechazada`, `cancelada`) son solicitudes y se ven en
[Solicitudes de acceso](#solicitudes-de-acceso-b40): por las rutas de miembros
responden `404`.

```ts
Miembro        = { id: uuid,                       // id de la membresía
                   usuario: { id: uuid, nombre: string, nombreVisible: string | null,
                              nombreUsuario: string | null, correo: string },
                   rol: RolEmpresa,
                   estado: "activa" | "suspendida",
                   origen: "creador" | "codigo" | "dominio",
                   esYo: boolean,                  // es quien hace la petición
                   miembroDesde: ISO 8601 }        // aprobación, acceso inmediato o creación
DetalleMiembro = Miembro & { aprobadoPor: { id: uuid, nombre: string } | null,
                             actualizadoEn: ISO 8601 }
```

#### Regla del último Administrador

La empresa **siempre conserva al menos un Administrador activo** (rol base
`administrador`, membresía `activa`). Quitarle ese rol, suspender o quitar al
**último** responde:

**409 ULTIMO_ADMINISTRADOR**: "Es el único Administrador activo de la
empresa. Nombra a otro antes de hacer este cambio."

- Vale también sobre uno mismo: un Administrador puede degradarse,
  suspenderse o salir solo si queda otro.
- Un Administrador **suspendido** no cuenta como "otro".
- Los cambios de miembros de una empresa se hacen **de a uno** (candado por
  empresa): si dos Administradores se quitan el rol a la vez, uno lo consigue
  y el otro recibe el `409`.

#### GET /members

Miembros de la empresa, **por nombre**. Permiso: Administración `ver`.

| Parámetro | Reglas |
|---|---|
| `q` | Opcional, hasta 80 caracteres. Busca, sin distinguir mayúsculas, en nombre, nombre visible, @usuario y correo. Se acepta con `@` (`@andrea`). El texto es literal: `%` y `_` no son comodines. Vacío no filtra. |
| `rolId` | Opcional. Solo los de ese rol. Un rol de otra empresa simplemente no devuelve nada. |
| `estado` | Opcional: `activa` o `suspendida`. Sin él, los dos. |

Se pueden combinar. Un parámetro desconocido o mal formado responde
`400 VALIDACION`.

**200 OK** → `{ "miembros": Miembro[] }`

#### GET /members/:id

**200 OK** → `{ "miembro": DetalleMiembro }`. Permiso: Administración `ver`.

#### PATCH /members/:id

Cambia el rol. Permiso: Administración `editar`.

```json
{ "rolId": "5b0c..." }
```

**200 OK** → `{ "miembro": DetalleMiembro }` con el rol nuevo. El cambio vale
desde la siguiente petición de esa persona (el permiso se revisa cada vez).

- Si ya tenía ese rol, no cambia nada ni deja fila en la bitácora.
- `rolId` de otra empresa o inexistente: `400 VALIDACION` en `campos.rolId`.

#### POST /members/:id/suspend

Suspende el acceso. Permiso: Administración `editar`. Cuerpo opcional:

```json
{ "motivo": "Licencia sin goce de sueldo" }
```

`motivo` (hasta 500, se recorta; vacío cuenta como ninguno) queda **solo en
la bitácora** (`membresia.suspender`): no sale en la respuesta ni se le
muestra a la persona. Sin cuerpo también vale. Más de 500 o campos de más:
`400 VALIDACION`.

**200 OK** → `{ "miembro": DetalleMiembro }` con `estado: "suspendida"`.
**Idempotente** (la segunda vez no deja otra fila en la bitácora).

- La persona **deja de entrar en su siguiente petición**: con su mismo token
  recibe `403 SIN_ACCESO_EMPRESA`.
- Sus sesiones abiertas en esta empresa quedan **sin empresa activa**: el
  próximo `refresh` le da un token con `tid: null`. **No se cierran**: sigue
  en sus otras empresas.
- Un código de invitación no sirve para volver (B39).

#### POST /members/:id/reactivate

Devuelve el acceso. Permiso: Administración `editar`. Sin cuerpo.

**200 OK** → `{ "miembro": DetalleMiembro }` con `estado: "activa"`.
**Idempotente.** La persona vuelve a entrar con
[`switch-tenant`](auth.md#post-authswitch-tenant) (o en su próximo login).

#### DELETE /members/:id

Quita a la persona de la empresa. Permiso: Administración `editar`.

**204 No Content.** La membresía **se borra**: la persona deja de entrar en su
siguiente petición, sus sesiones en esta empresa quedan sin empresa activa,
el próximo login no vuelve a ella y, si quiere regresar, **pide de nuevo con
un código** como cualquiera. Lo que pasó queda en la bitácora. Repetirlo
responde `404`.

Errores de las rutas con `:id`:

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 404 | `NO_ENCONTRADO` | No existe, es de otra empresa, es una solicitud o el id no es válido. |
| 409 | `ULTIMO_ADMINISTRADOR` | **Nuevo.** PATCH (a un rol que no es Administrador), suspend o DELETE sobre el último Administrador activo. |

### Datos de la empresa (B42)

El `:id` de la URL tiene que ser **la empresa del token**. Otra empresa
responde **403 `SIN_ACCESO_EMPRESA`**, aunque la persona también la
administre: para administrarla, primero cambia a ella con `switch-tenant`.

```ts
DatosEmpresa = { id: uuid,
                 nombre: string,                   // la razón social
                 verificada: boolean,
                 tipo: "empresa",
                 ruc: string | null,
                 tamanoEquipo: "1-5" | "6-20" | "21-50" | "50+" | null,
                 plan: string,                     // "beta"
                 creadaEn: ISO 8601 }
```

#### GET /tenants/:id

**200 OK** → `{ "empresa": DatosEmpresa }`. Permiso: Administración `ver`.

#### PATCH /tenants/:id

Edita la razón social y el RUC. Permiso: Administración `editar`.

```json
{ "razonSocial": "Estudio Ruiz & Asociados", "ruc": "1790012345001" }
```

- Al menos uno de los dos, con **las mismas reglas que
  [`POST /tenants`](#post-tenants-b35)**. Otro campo (por ejemplo
  `tamanoEquipo` o `tenantId`) responde `400 VALIDACION`.
- Un **RUC distinto** vuelve a `verificada: false`: la verificación era del
  RUC anterior.
- Si nada cambia, responde igual y no deja fila en la bitácora.

**200 OK** → `{ "empresa": DatosEmpresa }`. El nombre nuevo aparece también
en `GET /auth/me`.

**400 VALIDACION** con `campos` (`razonSocial`, `ruc`, o `_cuerpo` si viene
vacío).

**409 RUC_EN_USO** con `campos.ruc`: otra empresa tiene ese RUC. No cambia
nada.

#### GET /tenants/:id/admin-summary

Los contadores de "Administrar empresa", al momento. Permiso:
Administración `ver`.

**200 OK**

```json
{
  "resumen": {
    "miembrosActivos": 8,
    "miembrosSuspendidos": 1,
    "solicitudesPendientes": 3,
    "codigosVigentes": 2
  }
}
```

`codigosVigentes` cuenta los que hoy se pueden canjear (ni revocados, ni
vencidos, ni sin usos): la misma regla que `estado: "vigente"` en
[`GET /invitations`](#get-invitations).

---

## PATCH /users/me/onboarding (B34)

Guarda todo lo de los 5 pasos de una vez y marca el onboarding como terminado.
Es el cuerpo que ya envía la app:

```json
{
  "nombreVisible": "Andrea Ruiz",
  "nombreUsuario": "andrea.r",
  "perfilProfesional": { "rol": "abogado", "materias": ["laboral"], "matricula": "17-2015-123" },
  "modo": "personal",
  "preferencias": {
    "usos": ["resumir_documentos"],
    "canal": "ambos",
    "notificaciones": { "plazos": true, "resumenDiario": false }
  }
}
```

| Campo | Reglas (las mismas de la app) |
|---|---|
| `nombreVisible` | 3 a 80 caracteres. |
| `nombreUsuario` | Se guarda sin tildes, en minúsculas, sin `@` ni espacios. 3 a 30 caracteres; empieza con letra; solo letras, números, `.` y `_`; sin dos símbolos seguidos ni al final; no puede ser un nombre reservado (`admin`, `soporte`, `leggal`...). |
| `perfilProfesional.rol` | `abogado`, `asistente_legal`, `contador`, `gerente`, `estudiante` u `otro`. |
| `perfilProfesional.materias` | Lista (puede ir vacía) de `laboral`, `civil`, `penal`, `tributario`, `societario`, `familia`, `administrativo`, `constitucional`, `propiedad_intelectual`. Se guarda sin repetidas y en ese orden. |
| `perfilProfesional.matricula` | Texto o `null`. **Solo se revisa y se guarda si el rol es `abogado`**: 3 a 30 caracteres, letras, números, espacios, `.`, `-` o `/`, al menos un número; se guarda en mayúsculas. |
| `modo` | `personal` o `colaborativo`. |
| `preferencias.usos` | Al menos uno de `resumir_documentos`, `controlar_plazos`, `organizar_casos`, `consultar_normativa`, `redactar_escritos`, `informes_clientes`. Sin repetidos y en ese orden. |
| `preferencias.canal` | `texto`, `voz` o `ambos`. |
| `preferencias.notificaciones` | `{ plazos: boolean, resumenDiario: boolean }`. |

Se puede repetir (la app reintenta si falla la red): actualiza los datos y
conserva la fecha en que terminó la primera vez.

**200 OK** → `{ "usuario": UsuarioApi }` con `onboardingCompleto: true`.

**400 VALIDACION** con `campos` (por ejemplo `nombreUsuario` o
`perfilProfesional.matricula`).

**409 USUARIO_EN_USO** con `campos.nombreUsuario`: otra persona tomó ese
@usuario mientras se llenaban los pasos. No se guarda nada.

### Orden al tocar "Empezar"

1. Si hace falta, `POST /tenants` con `{ "tipo": "personal" }` (idempotente).
2. `PATCH /users/me/onboarding`.

---

## Consultas de @usuario (B33)

Las usa el paso 1/5 del onboarding mientras la persona escribe. **Mismas
rutas que ya usa la app** (`/usuarios/...`, no `/users/username-...` como
decía el plan), para no cambiar el frontend.

**Límite:** 60 consultas por minuto por persona, **sumando** las dos rutas.
La app espera 400 ms después de cada tecla, así que escribir con normalidad
queda muy por debajo; el límite corta a quien recorre nombres en masa para
saber cuáles existen. La siguiente responde **429 DEMASIADOS_INTENTOS** con
`Retry-After` (segundos).

### GET /usuarios/disponible?usuario=<texto>

Se normaliza igual que al guardarlo (sin `@`, tildes ni espacios, en
minúsculas) y se revisa con las **mismas reglas de formato** que
`nombreUsuario` en el onboarding.

**200 OK** → `{ "usuario": "andrea.ruiz", "disponible": false }` (`usuario`
viene normalizado).

- Un nombre **reservado** (`admin`, `soporte`, `leggal`...) responde
  `disponible: false`, no un error: la app no conoce la lista.
- El @usuario **propio** responde `disponible: true`: la persona puede repetir
  el onboarding con el que ya tiene.

**400 VALIDACION** con `campos.usuario` si falta o no tiene formato válido.

### GET /usuarios/sugerencias?nombre=<nombre visible>

**200 OK** → `{ "sugerencias": ["andrea.ruiz", "andrearuiz", "aruiz"] }`

- Hasta **3**, **libres**, **sin repetidos**, con formato válido y sin
  reservados: cualquiera se puede elegir sin que falle.
- Se arman con el nombre y el primer apellido (con tres palabras o más, el
  primer apellido es la penúltima: "Andrea Ruiz Mora" → `andrea.ruiz`). Si las
  primeras están tomadas, siguen variantes con número (`andrea.ruiz1`...).
- El @usuario propio sí puede aparecer.
- Sin letras en el nombre (por ejemplo `"123"`) → `{ "sugerencias": [] }`.

**400 VALIDACION** con `campos.nombre`: falta, menos de 2 o más de 80
caracteres.

---

## Pendiente

- **Verificación del correo (B27):** acordar si se exige `correoVerificado`
  para crear o unirse a una empresa (revisión de la #35).
- **Verificar el RUC contra el SRI** desde el backend y marcar `verificada`.
- **Logo de la empresa** (B42, después): subida a R2 desde "Administrar
  empresa".
- **Paginación de `GET /members`**: hoy devuelve todos (los equipos de la beta
  son pequeños); con empresas grandes se agrega un cursor.
