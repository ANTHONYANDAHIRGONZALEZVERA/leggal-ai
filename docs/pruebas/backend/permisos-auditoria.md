# Pruebas: caché de permisos, permisos por rol y bitácora (B43, B44, B46 y B47)

> Contratos que se prueban: [`docs/api/permisos.md`](../../api/permisos.md#caché-de-permisos-b43)
> y [`docs/api/auditoria.md`](../../api/auditoria.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-02 · Rama: `feat/B43-B44-B46-permisos-auditoria` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/permisos/cache-permisos.spec.ts` | 12 | ✅ |
| Unitarias | `src/permisos/catalogo.spec.ts` (reglas de B44) | 9 nuevos | ✅ |
| Unitarias | `src/permisos/permisos.guard.spec.ts` (ahora con la caché) | 17 | ✅ |
| Unitarias | `src/empresas/esquemas.spec.ts` (`PATCH /roles/:id/permissions`) | 6 nuevos | ✅ |
| Unitarias | `src/auditoria/esquemas.spec.ts` | 15 | ✅ |
| Unitarias | `src/auditoria/cursor.spec.ts` | 5 | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/permisos-auditoria.e2e-spec.ts` | 25 | ✅ |

Las e2e usan correos `@pruebas-b43.leggal.test` y las ayudas de
`test/ayudas-empresa.ts`. Necesitan **PostgreSQL y Redis** de
`docker compose up -d` (`REDIS_URL` sale de `test/entorno-pruebas.ts`).

Desde B46 el registro, el login y crear una empresa escriben en
`auditoria`, así que las limpiezas de `auth`, `auth-sesion`, `permisos` y
`empresas` borran primero esas filas (la llave de `auditoria` a `empresas`
es `Restrict`, y al borrar a la persona quedarían sin actor). `auth` borra
también sus `auth.login_fallido` sin actor (correo sin cuenta) por la hora en
que empezó la suite.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Caché: primera y segunda vez | La primera lee la base (por la empresa y la persona); la segunda sale de Redis |
| Caché: invalidar | Sube la versión de la empresa; la siguiente lectura va a la base y después vuelve a salir de Redis |
| Caché: **carrera** | Si se invalida mientras se lee la base, lo leído queda con la versión vieja y no se usa |
| Caché: vida de 60 s | A los 59,999 s sirve; a los 60 s se descarta aunque nadie invalide |
| Caché: membresía en espera, suspendida, rechazada, cancelada o inexistente | `null` y no se guarda |
| Caché: sin `REDIS_URL` o Redis caído | Siempre la base, sin fallar; avisa en el log |
| Caché: dos empresas | Invalidar una no toca la otra |
| Reglas de B44 | Administrador en Administración solo `editar`; Aprobar IA solo Administrador y Abogado/a (también para roles propios); Auditoría solo `ver`/`ninguno`; los roles base cumplen sus propias reglas |
| Guard | Igual que antes, ahora con la caché: pide los permisos de la empresa y la persona **del token**; sin `tid` no los consulta |
| `PATCH /roles/:id/permissions` | Uno o varios módulos; rechaza sin `permisos`, vacío, módulo o nivel desconocido y campos de más |
| Filtros de `GET /audit` | 50 por defecto; convierte límite y fechas con zona; acciones válidas (`membresia`, `membresia.*`, exacta); rechaza acción rara, límite 0, 101 o decimal, fecha sin ISO, plataforma desconocida, parámetros de más y `hasta` antes de `desde` |
| Cursor | Ida y vuelta con milisegundos; texto cualquiera, JSON ajeno, fecha inválida o id que no es uuid → `400` en `cursor` |

## E2E

### Permisos por rol (B44)

| Caso | Esperado | Resultado |
|---|---|---|
| `GET /roles` | Los 5 roles base en orden, con `esSistema`, miembros (2 abogados) y los 8 módulos; Administración del Administrador bloqueada en `editar`; Aprobar IA de Asistente bloqueada en `ninguno`; Auditoría solo `ninguno`/`ver` | ✅ |
| `PATCH` | Cambia solo lo enviado; bitácora `rol.cambiar_permisos` con `antes`/`despues` y dispositivo; repetirlo no deja otra fila | ✅ |
| Reglas | Administrador sin Administración, Aprobar IA para Asistente o Contador, Auditoría en `editar`, nivel o módulo desconocido → `400` en el módulo; un cambio válido junto a uno inválido no guarda ninguno; `permisos` vacío → `400` | ✅ |
| **Aislamiento** | Ver o cambiar el rol de otra empresa, un id inexistente o mal formado → `404`; la otra empresa no cambia; la lista trae solo los roles propios | ✅ |
| Permisos | Abogado/a → `403 SIN_PERMISO`; espacio personal → `403 ESPACIO_PERSONAL` | ✅ |

### Caché de permisos (B43)

| Caso | Esperado | Resultado |
|---|---|---|
| Primera petición | Queda en Redis la entrada de la persona con la versión `0`, el rol y la matriz | ✅ |
| **Cambio en la matriz** | Contador sin Administración (`403`, ya en la caché) → se le da `ver` → **con el mismo token** `200`; se le quita → `403 SIN_PERMISO`; la versión de la empresa subió | ✅ |
| Redis caído (puerto sin Redis) | Permitido `200` y denegado `403` igual que siempre, en menos de 3 s (sin esperar timeouts) | ✅ |

### Eventos (B46)

| Caso | Esperado | Resultado |
|---|---|---|
| Registro, login y login fallido | `auth.registro`, `auth.login` (con el dispositivo de la app) y `auth.login_fallido` con `motivo: credenciales`, los tres **sin empresa**; la contraseña no aparece | ✅ |
| Crear empresa y canjear | `empresa.crear` con `tipo` y `invitacion.canjear` con `invitacionId` y `estado`, en la bitácora de la empresa; el código no aparece | ✅ |

### `GET /audit` (B47)

| Caso | Esperado | Resultado |
|---|---|---|
| Lista | La más nueva primero; solo eventos de la empresa (ningún `auth.*`); actor con nombre, `dispositivo` aparte (Chrome en Windows), `detalle` sin el dispositivo, IP | ✅ |
| Cursor | Con `limite=2`, 3 páginas que juntas son exactamente la lista completa, sin repetir ni saltar | ✅ |
| Filtros | Acción exacta, `membresia.*`, `invitacion` (sin `.*`), plataforma `android`, cliente `navegador`, sin coincidencias; `_` literal y no comodín de LIKE (`r_l`, `membresi_` e `invitaci_n.*` no encuentran nada) | ✅ |
| Usuario y fechas | Por usuario; `desde` y `hasta` incluidos; combinados con el usuario | ✅ |
| Inválidos | `limite` 0 o 101, acción rara, usuario que no es uuid, fecha sin ISO, `hasta` antes de `desde`, cursor alterado, `tenantId` → `400` con el campo | ✅ |
| **Aislamiento** | Otra empresa solo ve su propio `empresa.crear`; con un `usuarioId` de esta empresa, nada | ✅ |
| Permisos | Abogado/a (sin Auditoría) → `403 SIN_PERMISO` | ✅ |
