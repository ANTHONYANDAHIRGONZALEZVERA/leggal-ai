# Pruebas: miembros y datos de la empresa (B41 y B42)

> Contrato que se prueba:
> [`docs/api/empresas.md`](../../api/empresas.md#miembros-b41).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-11-29 · Rama: `feat/B41-B42-miembros-empresa` · Responsable: Joel
Actualizado: 2026-12-27 · Rama: `feat/miembros-rag-alcance` (motivo al
suspender)

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/empresas/esquemas.spec.ts` (bloques B41 y B42) | 20 | ✅ |
| E2E (PostgreSQL real) | `test/miembros-empresa.e2e-spec.ts` | 35 | ✅ |

Las e2e usan correos `@pruebas-b41.leggal.test`. Las ayudas comunes
(registrar, crear empresa, generar y canjear códigos, limpiar) están en
`test/ayudas-empresa.ts`, que también usa `administracion-empresa.e2e-spec.ts`
(B38 y B40). Cada archivo tiene su dominio para que, al correr en paralelo, la
limpieza de uno no borre lo del otro.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Filtros de `GET /members` | Sin filtros; recorta la búsqueda y quita la `@`; búsqueda vacía, de espacios o solo `@` no filtra; rol y estado; rechaza rol que no es uuid, estado de solicitud (`en_espera`), búsqueda de más de 80 y parámetros desconocidos |
| `PATCH /members/:id` | Pide un `rolId` uuid y nada más |
| `POST /members/:id/suspend` (3) | Sin cuerpo o `{}`: sin motivo; recorta el motivo y vacío o de espacios cuenta como ninguno; acepta 500 y rechaza 501, un número y campos de más |
| `PATCH /tenants/:id` | Razón social sola (recortada), RUC solo o los dos; rechaza vacío, razón social sin letras, cédula inválida, `tamanoEquipo` y `tenantId` |

## E2E

### Permisos y espacio personal (las 9 rutas)

| Caso | Esperado | Resultado |
|---|---|---|
| Sin token | `401` | ✅ |
| Token sin empresa | `403 EMPRESA_NO_ELEGIDA` | ✅ |
| Abogado/a, Asistente legal, Contador/a y Solo lectura | `403 SIN_PERMISO` | ✅ |
| Espacio personal, siendo su Administrador | `403 ESPACIO_PERSONAL` (lista, suspender, datos, edición y contadores) | ✅ |

### Lista y detalle (B41)

| Caso | Esperado | Resultado |
|---|---|---|
| Sin filtros | Activos y suspendidos ordenados por nombre, con `esYo` en quien consulta; la solicitud en espera no aparece; trae @usuario, correo, rol y origen | ✅ |
| Búsqueda | Por nombre sin distinguir mayúsculas, por apellido con tilde (`VÉLEZ`), por `@usuario` con arroba, por correo; sin coincidencias → `[]` | ✅ |
| Búsqueda literal | `%`, `_` y `` no son comodines de `LIKE`: `@carla_ruiz` no encuentra a `carlaxruiz`, `_` solo a quien lo tiene, `%` y `carla%ruiz` a nadie (antes del arreglo, la prueba fallaba) | ✅ |
| Filtros | Por rol, por estado y combinados (con la búsqueda también) | ✅ |
| Filtro inválido | `estado=en_espera`, `rolId` que no es uuid o parámetro desconocido → `400 VALIDACION` | ✅ |
| Detalle | Miembro aprobado con `aprobadoPor` y `actualizadoEn` | ✅ |
| Detalle de una solicitud, id inexistente o mal formado | `404 NO_ENCONTRADO` | ✅ |
| **Aislamiento** | Otra empresa solo se ve a sí misma; ver, cambiar rol, suspender o quitar a un miembro ajeno → `404` y el miembro sigue igual | ✅ |

### Cambios (B41)

| Caso | Esperado | Resultado |
|---|---|---|
| Cambiar rol | `200` con el rol nuevo; **con el mismo token** el miembro gana el permiso al momento; bitácora `membresia.cambiar_rol` con rol anterior, rol nuevo y `detalle.dispositivo`; el mismo rol otra vez no deja otra fila | ✅ |
| Rol de otra empresa | `400 VALIDACION` en `rolId` | ✅ |
| Suspender | `200 suspendida`, idempotente con una sola fila; con su mismo token `403 SIN_ACCESO_EMPRESA`; sus sesiones quedan sin empresa activa; el refresh da `empresaActivaId: null`; un código no lo hace volver (`403`) | ✅ |
| Suspender con motivo | Más de 500 o campos de más: `400`; con motivo: `200` y el motivo (recortado) queda en `membresia.suspender`, no en la respuesta; motivo de espacios: sin `motivo` en la bitácora | ✅ |
| Reactivar | `200 activa`, idempotente con una sola fila; vuelve a entrar con `switch-tenant` | ✅ |
| Quitar | `204`; la membresía desaparece; `ultima_empresa_id` queda nula; bitácora `membresia.quitar` con el estado y el dispositivo; su token da `403`; repetirlo da `404`; puede volver a pedir con un código (`en_espera`) | ✅ |

### Regla del último Administrador (B41)

| Caso | Esperado | Resultado |
|---|---|---|
| Único Administrador activo (hay otro, pero suspendido) | Quitarle el rol, suspenderlo o quitarlo → `409 ULTIMO_ADMINISTRADOR`; no cambia nada ni deja fila | ✅ |
| Con otro Administrador activo | Puede degradarse a sí mismo (`esYo: true`) | ✅ |
| Administrador suspendido | Se puede quitar aunque sea el único con ese rol | ✅ |
| **Dos Administradores se quitan el rol a la vez** | Uno `200`, el otro `409`; queda exactamente uno | ✅ |

### Datos de la empresa (B42)

| Caso | Esperado | Resultado |
|---|---|---|
| `GET /tenants/:id` | Datos completos: nombre, RUC, `tamanoEquipo: "6-20"`, plan, `verificada`, fecha | ✅ |
| **Aislamiento** | Con el token de otra empresa que la misma persona administra, un id inexistente o mal formado: `403 SIN_ACCESO_EMPRESA` en GET, PATCH y contadores; la otra empresa no cambia | ✅ |
| Editar | `200` con razón social recortada y RUC nuevo; un RUC nuevo vuelve a `verificada: false`; bitácora `empresa.actualizar` con `antes`, `despues` y dispositivo; `/auth/me` muestra el nombre nuevo; los mismos datos otra vez no escriben ni quitan la verificación | ✅ |
| RUC de otra empresa | `409 RUC_EN_USO` con `campos.ruc`; no cambia nada ni deja fila | ✅ |
| Inválido | Vacío (`_cuerpo`), cédula inválida, razón social corta, `tenantId` → `400 VALIDACION` | ✅ |

### Contadores (B42)

| Caso | Esperado | Resultado |
|---|---|---|
| Empresa nueva | 1 miembro activo y el resto en 0 | ✅ |
| Con movimiento | 2 activos, 1 suspendido, 3 solicitudes pendientes y 3 códigos vigentes (agotado, revocado y vencido no cuentan); lo de **otra empresa no suma** | ✅ |
