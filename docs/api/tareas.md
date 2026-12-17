# Tareas programadas (`/tasks`)

Trabajo que corre solo, de madrugada, y su disparo manual para
demostraciones. Código: `backend/src/tareas/`. Pruebas:
[docs/pruebas/backend/tareas.md](../pruebas/backend/tareas.md).

## Qué corre y cuándo

Hora de Ecuador (`America/Guayaquil`), con `@nestjs/schedule`.

| Hora | Nombre | Qué hace |
|---|---|---|
| 03:00 | `rag-revision` | Revisa que el índice del RAG esté sano: el trigger `nodos_grafo_busqueda`, el índice `nodos_grafo_tenant_id_busqueda_idx` y el diccionario `spanish` de PostgreSQL. Si falta algo, `Logger.error` |
| 04:00 | `limpieza` | Borra las sesiones vencidas o cerradas hace más de **30 días** y los códigos de verificación vencidos hace más de **1 día** |

### Por qué así

- **El RAG no se "sincroniza" de noche.** El texto de búsqueda de cada nodo
  lo llena un trigger en cada INSERT o UPDATE ([ia.md](ia.md#rag-interno)),
  así que siempre está al día. La tarea de las 03:00 solo comprueba que el
  trigger y el índice sigan ahí (por ejemplo, después de restaurar un
  respaldo).
- **Las tareas corren sin empresa.** Fuera de una petición no hay `tid`, así
  que RLS no les deja ver datos de ninguna empresa. Por eso solo tocan tablas
  sin `tenant_id` (`sesiones`, `codigos_verificacion`) o el catálogo de
  PostgreSQL. No hace falta ningún cruce nuevo en `CruceDeEmpresa`.
- **Las invitaciones no se tocan.** Tienen RLS, y una invitación vencida ya se
  rechaza por fecha al canjearla: marcarla no cambia nada.
- **30 días de sesiones.** Si aparece un refresh viejo robado, la fila todavía
  existe y la API lo detecta como reuso (cierra todas las sesiones de la
  persona) en vez de responder solo "token inválido". El guard de acceso
  mira la fila abierta más nueva de la familia, que nunca es una vencida hace
  30 días, así que ninguna sesión en uso se cae.
- **1 día de códigos.** Duran 10 minutos; el tope de reenvíos mira la última
  hora.

### Buenas prácticas que cumple

- **Nunca dos a la vez**: candado en memoria por tarea, y
  `waitForCompletion` de `@nestjs/schedule` salta la ejecución siguiente si
  la anterior sigue corriendo. La limpieza, además, toma un candado de
  PostgreSQL (`pg_try_advisory_xact_lock`): con varias instancias de la API,
  solo una limpia.
- **Un fallo no tumba el servidor**: cada tarea va en `try/catch` y el error
  queda en el log (`Logger`, contexto `Tareas`).
- **Contexto propio**: cada tarea automática corre con un contexto de base de
  datos nuevo y vacío (`conContextoBd`), sin restos de una petición.

### `CRON_HABILITADO`

| Valor | Efecto |
|---|---|
| sin valor | Encendidas solo con `NODE_ENV=production` |
| `true` | Encendidas (por ejemplo, para probarlas en desarrollo) |
| `false` | Apagadas. Las tareas siguen registradas, pero no hacen nada |

Las pruebas no corren las automáticas (`NODE_ENV=test`): llaman al servicio
directamente. El disparo manual funciona siempre.

## POST /tasks/rag/sincronizar

Revisa el índice del RAG ahora, sin esperar a las 03:00. Hace la misma
revisión global y, además, revisa el índice de **la empresa del token** y
rellena el texto de búsqueda de los nodos que no lo tengan (normalmente
ninguno; pasa si se cargaron datos con el trigger apagado). Nunca toca otras
empresas: corre con RLS como cualquier petición.

Permiso: Administración en `editar` (en los roles base, solo el
Administrador). Sin cuerpo.

**200 OK**

```json
{
  "ejecutadoEn": "2026-12-17T08:00:00.000Z",
  "duracionMs": 42,
  "estructura": { "trigger": true, "indice": true, "diccionario": true },
  "empresa": {
    "nodos": 12,
    "conDescripcion": 9,
    "reindexados": 0,
    "porTipo": [
      { "tipo": "documento", "nodos": 3 },
      { "tipo": "norma", "nodos": 9 }
    ]
  }
}
```

Deja el evento `tareas.rag_sincronizar` en la bitácora de la empresa, solo
con cifras (`nodos`, `reindexados`, `duracionMs`).

| Estado | `codigo` | Cuándo |
|---|---|---|
| 401 | `NO_AUTENTICADO` | Sin token, vencido o sesión cerrada |
| 403 | `EMPRESA_NO_ELEGIDA` | El token todavía no tiene empresa |
| 403 | `SIN_PERMISO` | El rol no tiene Administración en `editar` |
| 409 | `TAREA_EN_CURSO` | Ya se está sincronizando esta empresa |
