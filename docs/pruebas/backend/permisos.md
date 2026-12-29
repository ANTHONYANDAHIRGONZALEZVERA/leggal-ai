# Pruebas: roles y permisos (B08 y adelanto de B43)

> Contrato que se prueba: [`docs/api/permisos.md`](../../api/permisos.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fechas: 2026-11-23 y 2026-11-28 (revisión de Anthony) · Rama: `feat/B08-B09-roles-permisos` · Responsable: Joel

> El nombre de la rama dice B09 por error: en el plan, B09 es el rol
> `claude_lectura` y sigue pendiente. El guard es un adelanto de B43; la
> caché en Redis llegó después y se prueba en
> [permisos-auditoria.md](permisos-auditoria.md).

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/permisos/catalogo.spec.ts` | 19 | ✅ |
| Unitarias | `src/permisos/permisos.guard.spec.ts` | 17 | ✅ |
| E2E (PostgreSQL real) | `test/permisos.e2e-spec.ts` | 22 | ✅ |

Las e2e crean empresas `Empresa de prueba B08 …` y correos
`@pruebas-b08.leggal.test`, y los borran al terminar. El guard se prueba con
rutas de prueba registradas solo en la e2e (los módulos reales, como casos,
llegan después), importando `PermisosModule` igual que lo hará un módulo real.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Catálogo | Los 8 módulos en el orden de la pantalla y los 5 roles con sus nombres |
| Matriz | Cada módulo × rol igual a la tabla del plan (escrita aparte en la prueba) |
| Regla de la IA | Solo `administrador` y `abogado` aprueban; un rol propio (`clave` null) tampoco |
| Auditoría | Ningún rol la tiene en `editar` |
| `alcanzaNivel` | `editar` incluye `ver`; `ninguno` no alcanza para nada |
| Guard: membresía activa con el nivel | Pasa y deja la membresía para la ruta; pide los permisos de la empresa y la persona **del token** (desde B43, a la caché) |
| Guard: nivel insuficiente o sin fila para el módulo | `403 SIN_PERMISO` |
| Guard: membresía `en_espera`, `suspendida` o `rechazada`, o no es miembro | `403 SIN_ACCESO_EMPRESA` |
| Guard: `tid` null | `403 EMPRESA_NO_ELEGIDA` sin consultar permisos |
| Guard: aprobar IA con nivel `editar` en la base | Solo pasan Administrador y Abogado/a |
| Guard usado sin `@RequierePermiso()` o sin `JwtAuthGuard` | `500` (error de programación) |

## E2E

### Seed de roles base

| Caso | Esperado | Resultado |
|---|---|---|
| **Base limpia, solo migraciones** (sin filas en `modulos`, como en el servidor) | `aplicarRolesBase` crea los 8 módulos, 5 roles y 40 permisos. Corre en una transacción que se deshace al final: no borra nada de la base local | ✅ |
| Módulo con nombre y orden cambiados | `aplicarRolesBase` no lo reescribe; el seed (`sincronizarModulos`) lo deja igual al catálogo | ✅ |
| Empresa nueva | 5 roles (`es_sistema`) y 40 permisos iguales a la matriz | ✅ |
| Correrlo otra vez | 0 creados, 0 corregidos y las filas idénticas | ✅ |
| Personalización del administrador (nivel y nombre) | Se respeta | ✅ |
| `aprobar_ia` subido a mano en Contador/a y en un rol propio; Administrador bajado a `ver` en Administración | Se corrigen las 3 filas; el resto del rol propio no se toca | ✅ |
| Rol "Administrador" creado antes del seed sin `clave` | Se adopta (no se duplica); se crean los otros 4 | ✅ |
| **Aislamiento** | Aplicar los roles en una empresa no corrige nada de otra | ✅ |

### Guard `@RequierePermiso()`

| Rol | Ver casos | Editar casos | Aprobar IA | Ver auditoría |
|---|---|---|---|---|
| Administrador | 200 | 201 | 201 | 200 |
| Abogado/a | 200 | 201 | 201 | 403 |
| Asistente legal | 200 | 201 | 403 | 403 |
| Contador/a | 200 | 403 | 403 | 403 |
| Solo lectura | 200 | 403 | 403 | 403 |

| Caso | Esperado | Resultado |
|---|---|---|
| Las 20 combinaciones de la tabla | Como en la tabla | ✅ |
| Formato del 403 | `{ codigo: "SIN_PERMISO", mensaje, campos: null }` | ✅ |
| La ruta recibe la membresía | `rolClave` y la empresa del token | ✅ |
| Administrador con membresía `en_espera`, `suspendida` o `rechazada` | `403 SIN_ACCESO_EMPRESA` "No tienes acceso a esta empresa." | ✅ |
| Token con `tid: null` | `403 EMPRESA_NO_ELEGIDA` "Elige una empresa para continuar." | ✅ |
| **Aislamiento**: Administrador de una empresa con el `tid` de otra | `403 SIN_ACCESO_EMPRESA` | ✅ |
| Rol propio con `aprobar_ia` en `editar` en la base | `403 SIN_PERMISO` igual | ✅ |
| Sin token / después del logout | `401` / `401 SESION_REVOCADA` (JwtAuthGuard va primero) | ✅ |

## Las pruebas detectan errores reales

| Cambio a propósito | Unitarias que fallaron | E2E que fallaron |
|---|---|---|
| El guard deja de exigir que el rol sea Administrador o Abogado/a para aprobar IA | 4 | 1 |
| El guard acepta cualquier membresía, no solo la activa | 3 | 3 |
| El guard deja pasar tokens sin empresa | 1 | 1 |
| El seed deja de corregir `aprobar_ia` | 0 | 1 |
| `aplicarRolesBase` deja de asegurar los módulos (el fallo que encontró Anthony) | 0 | 1 (base limpia) |

## Probado contra la base de Docker

`npm run db:seed` dos veces con una empresa de demostración: la primera crea 5
roles y 40 permisos; la segunda, 0 y 0. La consulta de la matriz en
PostgreSQL coincide con la tabla del contrato.

Las e2e ya no corren el seed antes de empezar: como en el servidor, la
creación de roles tiene que funcionar con el catálogo vacío.
