# Contrato: roles y permisos (B08, B43 y B44)

> Formato de error y códigos: [`auth.md`](auth.md). Pruebas:
> [`docs/pruebas/backend/permisos.md`](../pruebas/backend/permisos.md).

## Módulos y niveles

La pantalla "Permisos por rol" muestra 8 módulos. Cada rol tiene un nivel en
cada uno: `ninguno`, `ver` o `editar`. `editar` incluye `ver`.

| Clave | Nombre en la app |
|---|---|
| `casos` | Casos |
| `clientes` | Clientes |
| `documentos` | Documentos (también el grafo de conocimiento, [grafos.md](grafos.md): `ver` = ver la red, `editar` = crear, generar y borrar) |
| `actividades` | Actividades |
| `asistente_ia` | Asistente IA (`editar` = poder usarlo) |
| `aprobar_ia` | Aprobar respuestas IA |
| `administracion` | Administración (empresa, miembros, solicitudes, códigos, permisos y plan) |
| `auditoria` | Auditoría (solo tiene sentido `ver`: la bitácora es de solo inserción) |

## Roles base

Cada empresa recibe estos cinco roles al crearse. El administrador puede
ajustar los niveles después (B44).

| Módulo | Administrador | Abogado/a | Asistente legal | Contador/a | Solo lectura |
|---|---|---|---|---|---|
| Casos | editar | editar | editar | ver | ver |
| Clientes | editar | editar | editar | ver | ver |
| Documentos | editar | editar | editar | ver | ver |
| Actividades | editar | editar | editar | ver | ver |
| Asistente IA | editar | editar | editar | ninguno | ninguno |
| Aprobar respuestas IA | editar | editar | ninguno (bloqueado) | ninguno (bloqueado) | ninguno (bloqueado) |
| Administración | editar | ninguno | ninguno | ninguno | ninguno |
| Auditoría | ver | ninguno | ninguno | ninguno | ninguno |

En la API, cada rol base se identifica por su `clave` (`administrador`,
`abogado`, `asistente_legal`, `contador`, `solo_lectura`), que no cambia
aunque la empresa le cambie el nombre.

### Reglas que no se pueden cambiar

1. **Solo Administrador y Abogado/a aprueban respuestas de la IA.** Para los
   demás roles, también los que cree la empresa, "Aprobar respuestas IA"
   aparece bloqueado. El backend lo exige aunque el nivel diga `editar`.
2. **Administrador nunca baja de `editar` en Administración**, para que la
   empresa no se quede sin nadie que la administre.

## Cómo se revisa cada petición

Las rutas de una empresa declaran el permiso que piden, por ejemplo
`@RequierePermiso('casos', 'editar')`. El backend revisa en este orden y se
detiene en el primer fallo:

| Paso | Si falla | Qué hace la app |
|---|---|---|
| 1. Token válido y sesión abierta | `401` (`NO_AUTENTICADO`, `TOKEN_INVALIDO`, `TOKEN_EXPIRADO` o `SESION_REVOCADA`) | Lo de siempre: refresh o vuelta al login |
| 2. Cuenta activa | `403 USUARIO_INACTIVO` | Explica que la cuenta está suspendida |
| 3. El token trae una empresa (`tid`) | `403 EMPRESA_NO_ELEGIDA`: "Elige una empresa para continuar." | Lleva a "Elige tu espacio" |
| 3. Membresía **activa** en esa empresa (no `en_espera`, `suspendida` ni `rechazada`, y existe) | `403 SIN_ACCESO_EMPRESA`: "No tienes acceso a esta empresa." | Refresca `/auth/me`: la lista de empresas cambió |
| 4. El rol tiene el nivel pedido en el módulo | `403 SIN_PERMISO`: "No tienes permiso para hacer esto." | Muestra "No tienes permiso" |

La empresa sale siempre del `tid` del token, nunca del cuerpo ni de la URL.

Cada caso tiene su propio `codigo` porque la app reacciona distinto; el
`mensaje` sirve para mostrarlo tal cual. Ejemplo:

```json
{
  "codigo": "EMPRESA_NO_ELEGIDA",
  "mensaje": "Elige una empresa para continuar.",
  "campos": null
}
```

## Caché de permisos (B43)

Los permisos **no viajan en el JWT**: el guard los consulta en cada petición,
para que quitar un permiso, cambiar un rol o suspender a alguien aplique **en
la siguiente petición** y no cuando venza el token (15 minutos). Para no ir a
la base cada vez, los guarda en Redis por poco tiempo:

- Un hash por empresa (`permisos:{tenantId}`) con un campo por persona: su
  rol y el nivel de cada módulo. Solo se guardan **membresías activas**.
- Cada entrada vive **60 s** como máximo.
- Cualquier cambio de una membresía activa (rol, suspender, quitar) o de la
  matriz de un rol **sube la versión de la empresa** después de confirmarse, y
  las entradas con la versión anterior se descartan. La versión se lee antes
  de consultar la base, así que un cambio que se confirma "mientras tanto"
  tampoco deja guardado el dato viejo.
- **Redis es opcional.** Sin `REDIS_URL`, o si Redis no responde, el guard
  consulta la base: más lento, nunca incorrecto. Los comandos fallan al
  momento (sin cola ni reintentos), así que una caída de Redis no deja
  peticiones colgadas.

Para la app no cambia nada: mismas respuestas y mismos códigos.

## Permisos por rol (B44)

Rutas de la empresa activa, como las de
[administración](empresas.md#administración-de-la-empresa-b38-a-b42): la
empresa sale del `tid`, piden el permiso **Administración** (`ver` para leer,
`editar` para cambiar) y responden `403 ESPACIO_PERSONAL` en el espacio
personal.

```ts
PermisoModulo = { modulo: "casos" | "clientes" | ... | "auditoria",
                  nombre: string,                     // "Casos"
                  nivel: "ninguno" | "ver" | "editar",
                  niveles: ("ninguno" | "ver" | "editar")[] }   // los que se pueden elegir
RolConPermisos = { id: uuid, codigo: string | null, nombre: string,
                   esSistema: boolean,                // uno de los cinco roles base
                   miembros: number,                  // activos y suspendidos
                   permisos: PermisoModulo[] }        // los 8, en el orden de la pantalla
```

`niveles` le dice a la app qué opciones mostrar: **si trae uno solo, el módulo
va bloqueado** (por ejemplo "Aprobar respuestas IA" de Asistente legal, o
Administración del Administrador).

### GET /roles

Los roles de la empresa: los cinco base primero, en su orden, y después los
que cree la empresa, por nombre. Sirve también para el filtro por rol de
"Miembros y roles".

**200 OK** → `{ "roles": RolConPermisos[] }`

### GET /roles/:id/permissions

**200 OK** → `{ "rol": RolConPermisos }`

### PATCH /roles/:id/permissions

Cambia solo los módulos enviados.

```json
{ "permisos": { "casos": "editar", "clientes": "ninguno" } }
```

**200 OK** → `{ "rol": RolConPermisos }` con la matriz nueva. Aplica en la
siguiente petición de cada miembro con ese rol.

- Si un nivel rompe una regla, **no se guarda nada** (tampoco los demás
  módulos del pedido) y responde **400 VALIDACION** con el módulo en
  `campos`, por ejemplo `campos["permisos.aprobar_ia"]`:

| Regla | Mensaje |
|---|---|
| Administrador en Administración | "El Administrador siempre puede editar la Administración" |
| Aprobar respuestas IA en un rol que no es Administrador ni Abogado/a | "Solo Abogado/a y Administrador pueden aprobar respuestas de la IA" |
| Auditoría en `editar` | "La bitácora es de solo lectura: elige Ver o Ninguno" |

- Un módulo desconocido, un nivel desconocido o `permisos` vacío también
  responden `400 VALIDACION`.
- Si nada cambia, no escribe ni deja fila en la bitácora. Si cambia, deja
  `rol.cambiar_permisos` con `antes` y `despues` de cada módulo
  ([auditoria.md](auditoria.md)).

**404 NO_ENCONTRADO**: el rol no existe, es de otra empresa o el id no es
válido.

## Catálogo de módulos en el servidor

La tabla `modulos` no la llena una migración: la asegura el backend cada vez
que aplica los roles base a una empresa (inserta solo los módulos que falten).
Así crear una empresa funciona en un servidor donde solo corre
`prisma migrate deploy`. `npm run db:seed` además corrige nombres y orden.
