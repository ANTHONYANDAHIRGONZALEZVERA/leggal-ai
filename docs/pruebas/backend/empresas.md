# Pruebas: empresas, códigos, onboarding y switch-tenant (B34, B35, B39 y B45)

> Contratos que se prueban: [`docs/api/empresas.md`](../../api/empresas.md) y
> [`POST /auth/switch-tenant`](../../api/auth.md#post-authswitch-tenant).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-11-29 · Rama: `feat/B35-B45-empresas-onboarding` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/empresas/ruc.spec.ts` | 13 | ✅ |
| Unitarias | `src/empresas/codigo-invitacion.spec.ts` | 3 | ✅ |
| Unitarias | `src/empresas/esquemas.spec.ts` | 15 | ✅ |
| Unitarias | `src/usuarios/esquemas.spec.ts` | 10 | ✅ |
| E2E (PostgreSQL real) | `test/empresas.e2e-spec.ts` | 42 | ✅ |

Las e2e usan correos `@pruebas-b35.leggal.test`. Al terminar borran las
empresas donde participó alguien de estas pruebas (en cascada: roles,
permisos, membresías e invitaciones), su bitácora y las personas. Estas
pruebas crean los códigos directo en la base con la misma huella (HMAC) que
usa el servidor, para poder armar casos vencidos o revocados sin esperar; la
ruta para generarlos (B38) se prueba en [administracion.md](administracion.md).

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| RUC válidos: sociedad, persona natural, entidad pública, provincia 30 | Se aceptan |
| RUC inválidos: largo, letras, provincia, tercer dígito 7, cédula inválida, establecimiento 000 | El mensaje de la app para cada caso |
| Cédula | Dígito verificador módulo 10 |
| Código de invitación | `acc-7k2`, `ACC 7K2` y `ACC7K2` dan la misma huella; la huella no contiene el código y cambia con el secreto del servidor |
| `POST /tenants` | Recorta la razón social; traduce el tamaño (`6-20` → `de_6_a_20`); rechaza RUC inválido, tamaño desconocido, `tenantId` y datos de empresa en el espacio personal |
| Código en el cuerpo | Se normaliza; rechaza 5 o 7 caracteres y solo guiones |
| Onboarding | Normaliza el @usuario (`@Andréa.R ` → `andrea.r`); materias y usos sin repetidos y en orden; matrícula en mayúsculas y solo para abogados; rechaza @usuario reservado o mal formado, matrícula sin números, sin usos, rol desconocido y campos de más |

## E2E

### `POST /tenants` (B35)

| Caso | Esperado | Resultado |
|---|---|---|
| Crear empresa | `201`; `empresa` con `verificada: false`; token con su `tid` y el **mismo `sid`**; 5 roles y 40 permisos; el creador es Administrador `activa` con origen `creador`; `/auth/me` la muestra como activa | ✅ |
| Refresh después de crearla | El anterior da `401 SESION_REVOCADA`; el nuevo conserva el `tid` y la sesión sigue abierta | ✅ |
| RUC repetido | `409 RUC_EN_USO` con `campos.ruc` | ✅ |
| Cédula inválida, tamaño desconocido, `tenantId` | `400 VALIDACION` con el campo marcado | ✅ |
| Espacio personal dos veces | `201` y después `200` con **el mismo** espacio; una sola membresía personal | ✅ |
| Espacio personal: dos pedidos a la vez | Uno `201`, otro `200`, un solo espacio | ✅ |
| **Aislamiento**: el espacio personal de otra persona | Su código da `404 CODIGO_INVALIDO` en vista previa y canje; aun con una membresía en el espacio de otra, `POST /tenants` personal crea el propio (`201`, otro id) | ✅ |
| **Aislamiento** | El espacio personal de cada persona es suyo; `/auth/me` de una no muestra el de otra | ✅ |
| Sin token | `401` | ✅ |

### `POST /auth/switch-tenant` y refresh (B45)

| Caso | Esperado | Resultado |
|---|---|---|
| Cambiar a otra empresa propia | `200`, `tid` nuevo con el mismo `sid`; `/auth/me` la marca como activa; el refresh anterior da `401 SESION_REVOCADA`; el nuevo conserva el `tid` | ✅ |
| Gracia del refresh después de un switch: R1 → R2, switch con R2 y se reenvía R1 | `200` con el `tid` de la empresa **nueva** | ✅ |
| **Aislamiento**: empresa de otra persona | `403 SIN_ACCESO_EMPRESA`, y la sesión no cambia | ✅ |
| Membresía en espera, suspendida, rechazada o cancelada | `403 SIN_ACCESO_EMPRESA` | ✅ |
| Sin `empresaId` o mal formado | `400 VALIDACION` en `empresaId` | ✅ |
| Refresh después de que la suspendieron en la empresa | Token nuevo con `tid: null`; `/auth/me` con `empresaActivaId: null` | ✅ |
| Login | Recupera la última empresa si la membresía sigue activa; si la suspendieron, entra sin empresa | ✅ |

### Códigos y solicitudes (B39)

| Caso | Esperado | Resultado |
|---|---|---|
| Vista previa | `200` con empresa, rol (`asistente_legal`, "Asistente legal") y `requiereAprobacion`; acepta el código sin guion y en minúsculas; no crea nada | ✅ |
| Código inexistente | `404 CODIGO_INVALIDO` | ✅ |
| Vencido, revocado o sin usos | `410 CODIGO_VENCIDO` en vista previa y canje | ✅ |
| Ya es miembro | `409 YA_ES_MIEMBRO` | ✅ |
| Canje con aprobación | `201`, `en_espera`, `sesion: null`; membresía origen `codigo`; el código suma un uso; `/auth/me` la muestra en espera y no como activa; repetir el canje o la vista previa da `409 SOLICITUD_EXISTENTE` | ✅ |
| Canje con acceso inmediato | `201`, `aprobada`, `sesion` con el `tid` de la empresa y el mismo `sid` | ✅ |
| Volver a pedir después de un rechazo | `201` en espera con **la misma** membresía (no se duplica) | ✅ |
| Membresía suspendida | `403 SIN_ACCESO_EMPRESA`: el código no salta la suspensión | ✅ |
| Último uso, dos personas a la vez | Una `201` y la otra `410` | ✅ |
| `GET /join-requests/me` (**aislamiento**) | Solo las de la persona; otra persona y el creador de la empresa ven `[]` | ✅ |
| Cancelar | `204` dos veces (idempotente); queda `cancelada`; `/auth/me` ya no la muestra; se puede volver a pedir y reutiliza la membresía | ✅ |
| Cancelar una ya aprobada | `204` y sigue `activa` | ✅ |
| **Aislamiento**: cancelar la de otra persona | `404 NO_ENCONTRADO` y no la toca; id mal formado también `404` | ✅ |
| Límite de intentos | 5 intentos fallidos (vista previa y canje sumados) y el sexto, aun con un código bueno, da `429 DEMASIADOS_INTENTOS` con `Retry-After` cerca de 3600; la bitácora tiene 5 filas y ninguna guarda el código; otra persona no se ve afectada | ✅ |

### `PATCH /users/me/onboarding` (B34)

| Caso | Esperado | Resultado |
|---|---|---|
| Onboarding completo | `200` con `onboardingCompleto: true` y el @usuario normalizado; el perfil guarda rol, materias en orden, matrícula en mayúsculas, modo, usos en orden, canal y las dos notificaciones | ✅ |
| Repetirlo | Actualiza los datos y conserva la fecha en que terminó | ✅ |
| @usuario de otra persona | `409 USUARIO_EN_USO` con `campos.nombreUsuario`, sin guardar nada a medias | ✅ |
| Datos inválidos | `400 VALIDACION` con exactamente `nombreUsuario`, `perfilProfesional.matricula` y `preferencias.usos` | ✅ |
| Sin token | `401` | ✅ |

## Las pruebas detectan errores reales

Se rompió el código a propósito para comprobar que las e2e fallan:

| Cambio a propósito | E2E que fallaron |
|---|---|
| El refresh y el login conservan la empresa sin revisar la membresía | 2 |
| `switch-tenant` no revisa la membresía | 5 |
| Al cambiar de empresa, el refresh anterior se marca como usado en lugar de revocarlo | 2 |
| El espacio personal deja de ser idempotente | 2 |
| La vista previa no cuenta el intento | 1 |
| Cancelar también saca a quien ya fue aprobado | 1 |
| El espacio personal se busca por cualquier membresía, no solo la del creador | 1 |
| Los códigos de un espacio personal sí sirven | 1 |
| La gracia del refresh toma la empresa de la fila reutilizada y no de la más nueva | 1 |
