# Pruebas: RLS y aislamiento entre empresas (B36 y B37)

> Arquitectura que se prueba: [`docs/api/rls.md`](../../api/rls.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-06 · Rama: `feat/B36-B37-rls-aislamiento` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/prisma/contexto-bd.spec.ts` | 4 | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/rls-aislamiento.e2e-spec.ts` | 21 | ✅ |
| E2E existentes | Las 16 suites anteriores, ahora con RLS activo | 294 | ✅ sin cambios de comportamiento |

Las consultas de B37 van **directo** al cliente de la API (`PrismaService`,
rol `leggal_api`), sin pasar por controladores ni filtros del código. Muchas
omiten a propósito el filtro por `tenant_id`, así que lo que se ve es lo que
PostgreSQL deja pasar.

Los datos (dos empresas con roles, matriz, miembros, códigos y bitácora) se
crean con la API real. Para revisarlos se usa `test/bd-admin.ts`, un cliente
sin RLS que entra con el usuario de `DATABASE_URL` sin cambiar de rol.

**Cambio en todas las e2e:** antes preparaban y limpiaban datos con
`app.get(PrismaService)`. Ese cliente ahora está bajo RLS (sin contexto no ve
nada), así que pasaron a `bdAdmin()`. Las pruebas que miden la API siguen
usando HTTP.

## Unitarias

| Caso | Esperado |
|---|---|
| Peticiones en paralelo | Cada una empieza vacía y no ve el contexto de la otra |
| `fijarContextoBd` | Completa el contexto sin borrar lo anterior |
| `aplicarContextoBd` | Copia `app.tenant_id`, `app.usuario_id` y `app.hash_invitacion` con `set_config(…, true)`; sin valor va `''` |
| `usarEmpresaEnTransaccion` | Cambia la empresa solo en la transacción; el contexto de la petición no cambia |

## E2E (`test/rls-aislamiento.e2e-spec.ts`)

### La conexión

| Caso | Esperado |
|---|---|
| Rol de la API | `current_user` es `leggal_api`, sin superusuario ni BYPASSRLS |
| Tablas | Exactamente las nueve con `tenant_id` (desde el asistente de IA, también `consumos_ia`; desde el grafo, `nodos_grafo` y `aristas_grafo`; desde clientes, `clientes`), con RLS activado y forzado |
| Lotes | `$transaction([...])` lanza el error que explica cómo hacerlo |

### a) Sin contexto

| Caso | Esperado |
|---|---|
| Leer las cinco tablas | El cliente sin RLS ve filas en todas; la API ve **0** en todas, fuera de una petición y en una petición sin contexto |
| SQL crudo y transacción | `SELECT count(*)` crudo y una transacción también dan 0 |
| Escribir | `create` de un rol y `createMany` en la bitácora fallan con `row-level security`. `updateMany` y `deleteMany` afectan 0 filas. La base queda igual |

### b) Desde la empresa A

| Caso | Esperado |
|---|---|
| Consultas sin filtro | Las cinco tablas devuelven filas, todas de A |
| Fila de B por su id | `findUnique` de rol, membresía e invitación devuelve `null`. Un `include` desde la empresa B (tabla sin RLS) trae listas vacías |
| Actualizar o borrar B | `updateMany` y `deleteMany` afectan 0 filas; `update` de una fila responde P2025; un `UPDATE` crudo sin efecto. La base queda igual |
| Crear en B o mover a B | `create` de rol y `createMany` en la bitácora con el `tenant_id` de B fallan. Pasar invitaciones de A a B falla por `WITH CHECK` |
| Dentro de una transacción | Solo membresías de A |
| Bitácora | Ni la propia empresa puede actualizar ni borrar eventos (`permission denied`) |
| Dos peticiones a la vez | 30 consultas mezcladas de A, B y sin contexto: cada una ve solo lo suyo. La empresa no queda pegada a la conexión |

### Las excepciones abren solo lo justo

| Caso | Esperado |
|---|---|
| Solo la persona | Ve su única membresía y su rol, ninguna matriz, invitación ni evento de empresa. No puede actualizar su propia membresía (0 filas) |
| Solo el hash de un código | Ve esa invitación y su rol, no otra invitación de la misma empresa ni sus membresías. No puede gastar un uso (0 filas) |
| Eventos sin empresa | La persona ve los suyos (registro, intentos con códigos) y ninguno de otra persona |

### c) Los flujos que cruzan empresas siguen funcionando (por HTTP)

| Caso | Esperado |
|---|---|
| Recorrido completo | Registro, login, vista previa de un código de B, canje en A (entra) y en B (queda en espera). `/auth/me` muestra A activa y B en espera. `/join-requests/me` muestra las 2. B aprueba como Administradora, `switch-tenant` a B y `GET /members` de B la incluye. `GET /audit` de B tiene `empresa.crear` e `invitacion.canjear` y ningún evento de A |
| Cancelar una solicitud propia | `DELETE /join-requests/me/:id` en otra empresa responde 204 y la deja `cancelada` |
| Crear empresa | 5 roles y un Administrador activo |
| Foto y push | Subir la foto y registrar un token push funcionan; el evento `usuario.cambiar_foto` queda sin empresa |
| Login fallido sin cuenta | Queda en la bitácora sin empresa ni persona (`createMany`, sin `RETURNING`) |

El resto de los flujos (refresh, logout, verificación de correo, recuperación,
permisos, caché, solicitudes, miembros, roles) los cubren sus propias suites,
que siguen pasando completas con RLS activo.

## Corridas

`npm run build`, `npm run lint`, `npm test` (30 suites, 375 casos) y
`npm run test:e2e` (17 suites, 315 casos): todo en verde, en varias corridas
seguidas.
