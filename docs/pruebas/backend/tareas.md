# Pruebas: tareas programadas

> Contrato que se prueba: [`docs/api/tareas.md`](../../api/tareas.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-16 · Rama: `feat/ia-rag-cron` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/tareas/tareas-programadas.spec.ts` | 9 | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/tareas.e2e-spec.ts` | 6 | ✅ |

Las tareas automáticas no corren durante las pruebas (`NODE_ENV=test` deja
`CRON_HABILITADO` apagado): las unitarias y las e2e llaman al servicio
directamente. Las e2e usan dos empresas (A y B) y un Abogado/a de A, y
cuelgan de `@pruebas-tareas.leggal.test`; todo se borra al terminar.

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
| Sincronizar a mano | Solo la empresa del token; evento `tareas.rag_sincronizar` en su bitácora, con cifras |
| Nunca dos a la vez | La segunda sincronización de la misma empresa recibe 409 `TAREA_EN_CURSO`; otra empresa sí puede; al terminar se suelta el candado |

## E2E

| Caso | Esperado |
|---|---|
| `POST /tasks/rag/sincronizar` sin token | 401 |
| Token sin empresa | 403 `EMPRESA_NO_ELEGIDA` |
| Abogado (Administración en `ninguno`) | 403 `SIN_PERMISO` |
| Administrador de A, con un nodo de A y uno de B sin texto de búsqueda | 200: cuenta solo los 2 nodos de A (por tipo y con descripción), rellena el de A (`reindexados: 1`); el de B sigue sin texto y nada de B sale en la respuesta |
| Bitácora | Un evento `tareas.rag_sincronizar` en A con el actor; ninguno en B; sin etiquetas de los nodos |
| Limpieza | Borra la sesión vencida hace 40 días, la cerrada hace 31 y el código vencido hace 48 h; deja la vencida hace 10 días, la cerrada ayer y el código vencido hace 1 h |
| Después de limpiar | La sesión con la que se inició sesión sigue sirviendo (`GET /auth/me` 200) |
