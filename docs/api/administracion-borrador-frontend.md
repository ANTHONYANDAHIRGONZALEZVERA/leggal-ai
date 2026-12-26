# Administración de la empresa: borrador del frontend (B40-B44)

> **Propuesta, no contrato.** La escribió el frontend (F35-F37, F39 y F40) para
> avanzar con la API simulada (`frontend/src/services/api/mock-administracion.ts`)
> mientras llega el contrato de Joel. Cuando exista, su contrato manda: se ajusta
> la app y se borra este archivo.

Formato de error: el de [`auth.md`](auth.md#formato-de-error-estándar). Módulos,
niveles, roles y el orden del guard: [`permisos.md`](permisos.md).

## Reglas generales
- **La empresa sale siempre del `tid` del token**, como pide `permisos.md`. Por
  eso ninguna ruta lleva el id de la empresa. El plan nombra
  `GET /tenants/:id/admin-summary`; aquí va como `/tenants/current/...`. Si
  prefieres el `:id`, la app lo manda igual al del token.
- Todas son privadas y pasan por el guard: `administracion` con nivel `ver` para
  leer y `editar` para cambiar. Sus 403 son los de `permisos.md`
  (`EMPRESA_NO_ELEGIDA`, `SIN_ACCESO_EMPRESA` y `SIN_PERMISO`).
- Los roles van por su `clave` (`administrador`, `abogado`…), y en las
  respuestas, como `{ "clave", "nombre" }`.
- **El login recupera la última empresa activa** (ya lo dice `auth.md`). La app
  depende de eso: con `tid` nulo, todo lo de la empresa responde
  `EMPRESA_NO_ELEGIDA`.

## `GET /tenants/current/admin-summary` (B42): "Administrar empresa"
```json
{
  "empresa": { "id": "...", "razonSocial": "ACCONS S.A.S.", "ruc": "1790012345001", "verificada": true, "plan": "Prueba" },
  "contadores": { "miembros": 5, "solicitudesPendientes": 2 },
  "invitacion": { "codigo": "ACC-7K2", "rol": { "clave": "abogado", "nombre": "Abogado/a" }, "requiereAprobacion": true }
}
```
- `miembros` cuenta solo los activos.
- `invitacion` es `null` si la empresa no tiene código.
- Editar la razón social, el logo y el dominio llega después.

## Miembros (B41)
- **`GET /members`** → `{ "miembros": [Miembro] }`. Acepta `?q=` (nombre o
  @usuario) y `?rol=clave`, pero hoy la app trae la lista entera y filtra en el
  teléfono, así escribir no manda una petición por letra.
- **`PATCH /members/:id`** con `{ "rolClave"?: "contador", "estado"?: "activa" | "suspendida" }`
  → `{ "miembro": Miembro }`.
- **`DELETE /members/:id`** → `204`. Si ya no está, también `204`.
- **Regla:** siempre queda al menos un Administrador activo. Bajar de rol,
  suspender o quitar al último responde
  **`409 ULTIMO_ADMINISTRADOR`**: "La empresa necesita al menos un Administrador activo."
- Al suspenderla o quitarla, esa empresa deja de aparecer en su `/auth/me` y el
  guard le responde `SIN_ACCESO_EMPRESA`.

Así es cada `Miembro` (el `id` es el de la membresía, no el del usuario):
```json
{ "id": "mie-3", "nombre": "Carlos Andrade", "nombreUsuario": "candrade", "correo": "candrade@accons.ec",
  "rol": { "clave": "abogado", "nombre": "Abogado/a" }, "estado": "activa", "esYo": false }
```
`esYo` marca a quien hace la petición: la app no le deja suspenderse ni quitarse a sí mismo.

## Solicitudes de acceso (B40)
- **`GET /join-requests`** → `{ "solicitudes": [Solicitud] }`, solo las
  pendientes y de la más nueva a la más vieja.
- **`POST /join-requests/:id/approve`** con `{ "rolClave"?: "contador" }`
  → `204`. Sin `rolClave`, entra con el rol del código.
- **`POST /join-requests/:id/reject`** → `204`.
- **`POST /join-requests/approve-all`** → `{ "aprobadas": 3 }`. Cada persona
  entra con el rol de su código.
- Si la solicitud ya se respondió: **`409 SOLICITUD_DECIDIDA`**.

Así es cada `Solicitud`:
```json
{ "id": "sol-1", "persona": { "nombre": "Sofía Herrera", "correo": "sherrera@accons.ec" },
  "origen": { "tipo": "codigo", "codigo": "ACC-7K2" },
  "rol": { "clave": "abogado", "nombre": "Abogado/a" }, "creadaEn": "2026-11-28T12:00:00.000Z" }
```
`origen` también puede ser `{ "tipo": "dominio", "dominio": "accons.ec" }`.

## Permisos por rol (B44)
- **`GET /roles`** → `{ "roles": [{ "clave", "nombre", "permisos": { "casos": "editar", ... } }] }`,
  con los 8 módulos.
- **`PUT /roles/:clave/permisos`** con `{ "permisos": { ...los 8 módulos } }` →
  `{ "rol": { "clave", "nombre", "permisos" } }`.
- Si algo no se puede dar, responde **`400 PERMISO_BLOQUEADO`** y no guarda
  nada. En `campos` va un mensaje por cada módulo que falló. Lo que no se puede
  dar:
  - "Aprobar respuestas IA" para un rol que no sea Administrador ni Abogado/a;
  - Administración del Administrador por debajo de `editar`;
  - `editar` en Auditoría.
- Los cambios aplican en la siguiente petición (la caché corta de B43).

## `GET /me/permissions`: "No tienes permiso" (F40)
Cualquier miembro activo puede pedirla: no exige `administracion`.
```json
{ "rol": { "clave": "abogado", "nombre": "Abogado/a" }, "permisos": { "casos": "editar", "administracion": "ninguno", ... } }
```
Con esto la pantalla muestra su rol y lo que sí puede hacer. Si lo prefieres,
puede ir dentro de `/auth/me`, en la empresa activa.

## Qué hace la app con los 403 (`frontend/src/services/acceso.ts`)
| Código | Qué hace |
|---|---|
| `EMPRESA_NO_ELEGIDA` | Lleva a "Elige tu espacio" |
| `SIN_ACCESO_EMPRESA` | Vuelve a pedir `/auth/me`, avisa y lleva a elegir otra |
| `SIN_PERMISO` | Una pantalla sin datos muestra "No tienes permiso"; una acción rechazada lo abre |
| `USUARIO_INACTIVO` | Avisa que la cuenta está suspendida |

La app no reintenta los 4xx, porque darían lo mismo.

## Bitácora de auditoría (`GET /audit`)
La pantalla usa el contrato de [`auditoria.md`](auditoria.md) tal como está:
tipo (`accion`), persona (`usuarioId`), fecha (`desde`) y `cursor`. Lo que
ayudaría que agregue el backend, en orden:

1. **Nombres en la respuesta.** `detalle` trae `usuarioId`, `rolId` y
   `rolAnteriorId`, sin nombres. La app los busca en `GET /members` y
   `GET /roles`, pero no encuentra a quien ya quitaron ni sirve para un rol sin
   Administración: ahí se lee "quitó a un miembro". Proponemos que cada evento
   traiga `afectado: { id, nombre } | null` y los roles con su nombre.
2. **Qué más se registra.** El diseño también muestra casos, documentos,
   actividades y respuestas de la IA. Hoy solo hay cambios de administración.
   Cuando esos módulos anoten, la app ya muestra la acción aunque no la
   conozca ("registró caso cambiar estado"); luego se le pone su texto y el
   filtro por caso del diseño.
3. **Exportar.** El diseño tiene "Exportar bitácora". No hay ruta, así que el
   botón no se puso. Tendría que hacerlo el servidor: la app solo tiene las
   páginas que se leyeron.
