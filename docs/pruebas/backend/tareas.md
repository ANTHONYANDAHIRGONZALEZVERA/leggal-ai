# Pruebas: tareas programadas

> Contrato que se prueba: [`docs/api/tareas.md`](../../api/tareas.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-16 · Rama: `feat/ia-rag-cron` · Responsable: Joel
Actualizado: 2026-12-27 · Rama: `feat/miembros-rag-alcance` (alcance
`propio`/`empresa` y espera anti-spam)

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/tareas/tareas-programadas.spec.ts` | 18 | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/tareas.e2e-spec.ts` | 7 | ✅ |

Las tareas automáticas no corren durante las pruebas (`NODE_ENV=test` deja
`CRON_HABILITADO` apagado): las unitarias y las e2e llaman al servicio
directamente. Las e2e usan cuatro empresas (A y B para la empresa entera, C
y D para el alcance propio) y una Abogada de C, y cuelgan de
`@pruebas-tareas.leggal.test`; todo se borra al terminar.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| `CRON_HABILITADO` | Sin valor: encendido solo en producción; `true`/`false` mandan |
| Registro de las tareas | `rag-revision` a las `0 3 * * *` y `limpieza` a las `0 4 * * *`, las dos en `America/Guayaquil` |
| Limpieza | Borra sesiones con `venceEn` o `revocadoEn` de hace más de 30 días y códigos vencidos hace más de 1 día |
| Candado de PostgreSQL | Si otra instancia lo tiene, no borra nada y devuelve `null` |
| `CRON_HABILITADO=false` | Las automáticas no tocan la base |
| Fallo en una automática | Queda en el log y no se lanza (no tumba el servidor) |
| Revisión de las 03:00 | Log "sano" o, si falta el trigger, `Logger.error` "dañado" |
| Sincronizar a mano | Solo la empresa del token, `alcance: "empresa"`; evento `tareas.rag_sincronizar` en su bitácora, con cifras y el alcance |
| Nunca dos a la vez | La segunda sincronización de la misma empresa recibe 409 `TAREA_EN_CURSO`; otra empresa sí puede; al terminar se suelta el candado |
| Esquema del cuerpo (2) | Sin cuerpo o `{}` sin alcance; acepta `propio` y `empresa`; rechaza otro valor y campos de más |
| Sin Administración, sin pedir o pidiendo `empresa` (2) | `alcance: "propio"`: llama a `sincronizarAutor(empresa, usuario)`, nunca a la revisión global ni a la de la empresa; `estructura: null`; el evento dice `propio` |
| Sin membresía en la caché | Cuenta como sin Administración |
| Administrador que pide `propio` | Solo lo suyo, y sin espera (dos seguidas pasan) |
| Espera en memoria | La segunda antes de 5 min: 429 `SINCRONIZACION_RECIENTE` con `Retry-After` de lo que falta y sin tocar la base; otra persona no espera; a los 5 min vuelve a poder |
| Espera con Redis | `SET rag:espera:<empresa>:<usuario> 1 PX 300000 NX`; si ya estaba, 429 con el `PTTL` redondeado hacia arriba |
| Redis no responde | Avisa en el log y cuenta en memoria |

## E2E

| Caso | Esperado |
|---|---|
| `POST /tasks/rag/sincronizar` sin token | 401 |
| Token sin empresa | 403 `EMPRESA_NO_ELEGIDA` |
| `alcance: "todo"` | 400 `VALIDACION` en `alcance` |
| Administrador de A, con un nodo de A y uno de B sin texto de búsqueda | 200: cuenta solo los 2 nodos de A (por tipo y con descripción), rellena el de A (`reindexados: 1`); el de B sigue sin texto y nada de B sale en la respuesta |
| Bitácora | Un evento `tareas.rag_sincronizar` en A con el actor y `alcance: "empresa"`; ninguno en B; sin etiquetas de los nodos |
| Abogada de C pide `empresa` (C tiene 1 nodo del admin y 2 suyos; D, 1) | 200 `alcance: "propio"`, `estructura: null`: cuenta solo sus 2 nodos y rellena el suyo sin texto; el del admin sigue sin texto. Los nodos guardan su autor (`creado_por_id`) |
| La abogada otra vez enseguida | 429 `SINCRONIZACION_RECIENTE` con `Retry-After` entre 1 y 300; un solo evento en la bitácora, con `alcance: "propio"` |
| El Administrador de C justo después | 200 sin espera, `alcance: "empresa"`: los 3 nodos de C; nada de D |
| Limpieza | Borra la sesión vencida hace 40 días, la cerrada hace 31 y el código vencido hace 48 h; deja la vencida hace 10 días, la cerrada ayer y el código vencido hace 1 h |
| Después de limpiar | La sesión con la que se inició sesión sigue sirviendo (`GET /auth/me` 200) |
