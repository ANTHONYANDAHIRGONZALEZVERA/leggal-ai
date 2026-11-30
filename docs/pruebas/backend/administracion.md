# Pruebas: códigos de invitación y solicitudes de acceso (B38 y B40)

> Contrato que se prueba:
> [`docs/api/empresas.md`](../../api/empresas.md#administración-de-la-empresa-b38-a-b42).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-11-29 · Rama: `feat/B38-B40-codigos-solicitudes` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/empresas/codigo-invitacion.spec.ts` | 11 (8 nuevos) | ✅ |
| Unitarias | `src/empresas/esquemas.spec.ts` (bloques B38 y B40) | 13 nuevos | ✅ |
| Unitarias | `src/empresas/administracion.spec.ts` | 5 | ✅ |
| Unitarias | `src/comun/validacion/id.pipe.spec.ts` | 5 | ✅ |
| E2E (PostgreSQL real) | `test/administracion-empresa.e2e-spec.ts` | 36 | ✅ |

Las e2e usan correos `@pruebas-b38.leggal.test`. Al terminar borran primero la
bitácora de esas empresas (su llave a `empresas` es `Restrict`), después las
empresas (en cascada: roles, permisos, membresías e invitaciones) y las
personas. Los códigos se generan con la ruta real (`POST /invitations`).

`test/jest-e2e.json` sube el tiempo máximo por prueba a 30 s: las e2e corren
en paralelo y cada registro calcula un hash Argon2, así que con todas las
suites a la vez algunas pasaban de los 5 s por defecto (ya pasaba antes de
esta rama en `permisos` y `auth-sesion`).

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Generar código | Formato `ACC-7K2`; sin `0`, `O`, `1`, `I` ni `L`; normalizado tiene 6 caracteres; 500 seguidos sin repetir |
| Estado del código | `vigente`; `vencido` justo al llegar `venceEn`; `agotado` al llegar a `usosMaximos`; `revocado` manda sobre vencido y agotado |
| `POST /invitations` | Solo con `rolId`: pide aprobación, sin límite y sin vencimiento; la fecha con zona horaria se convierte a `Date` (UTC); rechaza sin rol, rol que no es uuid, 0 usos, usos con decimales, más de 1000, fecha pasada, fecha sin formato ISO y `tenantId` |
| `POST /join-requests/:id/approve` | Acepta sin cuerpo, `{}` o `{ rolId }`; rechaza `rolId` inválido y campos de más |
| Empresa de equipo | Devuelve el tenant del token; el espacio personal da `403 ESPACIO_PERSONAL` aunque sea Administrador; usarla sin `@RequierePermiso()` es un 500 (error de programación) |
| Rol de la empresa | Se busca filtrando por el tenant; uno ajeno da `400 VALIDACION` en `rolId` |
| `IdPipe` | Deja pasar un uuid; `123`, `me`, inyección SQL y vacío dan `404 NO_ENCONTRADO` con el mensaje de la ruta |

## E2E

### Permisos y espacio personal (las 7 rutas)

| Caso | Esperado | Resultado |
|---|---|---|
| Sin token | `401` | ✅ |
| Token sin empresa (`tid: null`) | `403 EMPRESA_NO_ELEGIDA` | ✅ |
| Abogado/a, Asistente legal, Contador/a y Solo lectura | `403 SIN_PERMISO` | ✅ |
| Espacio personal, siendo su Administrador | `403 ESPACIO_PERSONAL`; no se crea ningún código | ✅ |
| Administrador con la membresía suspendida | `403 SIN_ACCESO_EMPRESA` | ✅ |

### Códigos (B38)

| Caso | Esperado | Resultado |
|---|---|---|
| Crear | `201` con el código en claro, rol, usos, vencimiento, `estado: "vigente"` y autor; en la base solo la huella HMAC (el código no aparece en la fila); bitácora `invitacion.crear` sin código ni huella; el código sirve en la vista previa (B39), en minúsculas | ✅ |
| Acceso inmediato | Quien lo canjea recibe la sesión de la empresa | ✅ |
| Rol de otra empresa, rol inexistente, fecha pasada, 0 usos, `tenantId` | `400 VALIDACION` con el campo marcado; no se crea nada | ✅ |
| Lista | El más nuevo primero; estados `vigente`, `vencido` y `agotado` con sus usos; nunca trae `codigo` ni `hashCodigo` | ✅ |
| **Aislamiento** | Otra empresa ve la lista vacía y revocar su código da `404`; el código sigue sin revocar | ✅ |
| Revocar | `200` con `estado: "revocado"`; la segunda vez `200` con la misma fecha y una sola fila en la bitácora; el canje da `410 CODIGO_VENCIDO` | ✅ |
| Revocar con id mal formado o inexistente | `404 NO_ENCONTRADO` | ✅ |

### Solicitudes (B40)

| Caso | Esperado | Resultado |
|---|---|---|
| Lista | Solo las en espera, la más antigua primero, con solicitante, rol (con id) y origen `codigo`; no aparecen las canceladas ni los miembros con acceso inmediato | ✅ |
| **Aislamiento** | Otra empresa ve la lista vacía; aprobar o rechazar da `404`; "aprobar todas" no toca la solicitud ajena | ✅ |
| Aprobar cambiando el rol | `200 aprobada` con el rol nuevo; en la base `activa` con quién y cuándo; bitácora con rol final y rol pedido; la persona la ve `aprobada` en `/join-requests/me` y entra con `switch-tenant` | ✅ |
| Aprobar sin cuerpo | Entra con el rol del código | ✅ |
| Aprobar con un rol de otra empresa | `400 VALIDACION` en `rolId`; sigue en espera | ✅ |
| Ya aprobada (aprobar o rechazar) o cancelada por la persona | `409 SOLICITUD_NO_PENDIENTE`; el miembro aprobado sigue activo y con una sola aprobación en la bitácora | ✅ |
| Id mal formado, inexistente o la membresía del creador | `404 NO_ENCONTRADO` | ✅ |
| Rechazar | `200 rechazada`; bitácora `membresia.rechazar`; la persona la ve rechazada; `switch-tenant` da `403`; vuelve a pedir con el código y se reutiliza **la misma** membresía, que vuelve a la cola | ✅ |
| Aprobar todas | Las 3 pendientes quedan activas con el rol de su código, en orden; 3 filas en la bitácora con `enLote: true`; otra vez responde `[]` | ✅ |
