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

Revisa el índice del RAG ahora, sin esperar a las 03:00: rellena el texto de
búsqueda de los nodos que no lo tengan (normalmente ninguno; pasa si se
cargaron datos con el trigger apagado). Siempre dentro de **la empresa del
token**: nunca toca otras empresas, corre con RLS como cualquier petición.

Permiso de la ruta: Documentos en `ver` (quien puede ver el grafo; todos los
roles base). Lo que hace depende del **alcance**:

| Alcance | Quién | Qué hace |
|---|---|---|
| `empresa` | Solo con Administración en `editar` (en los roles base, el Administrador). Es su valor por defecto | Revisión global (trigger, índice y diccionario) y todos los nodos de la empresa |
| `propio` | Cualquiera. Es el **único** para quien no tiene Administración en `editar`: si pide `empresa`, recibe `propio` | Solo los nodos que creó quien llama (`nodos_grafo.creado_por_id`), sin la revisión global. **Espera de 5 minutos** entre llamadas para quien no administra (`429`) |

Los nodos creados antes de que existiera `creado_por_id` no tienen autor:
solo entran con `empresa`.

**Cuerpo (opcional)**

```json
{ "alcance": "propio" }
```

Sin cuerpo, o `{}`: `empresa` para quien administra y `propio` para los demás.

**200 OK** (`alcance: "empresa"`)

```json
{
  "ejecutadoEn": "2026-12-17T08:00:00.000Z",
  "duracionMs": 42,
  "alcance": "empresa",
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

Con `alcance: "propio"`, `estructura` es `null` y `empresa` cuenta solo los
nodos de quien llama (siempre de la empresa del token).

Deja el evento `tareas.rag_sincronizar` en la bitácora de la empresa, solo
con cifras (`alcance`, `nodos`, `reindexados`, `duracionMs`). Un `429` no
deja evento.

| Estado | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | `alcance` distinto de `propio` o `empresa`, o campos de más |
| 401 | `NO_AUTENTICADO` | Sin token, vencido o sesión cerrada |
| 403 | `EMPRESA_NO_ELEGIDA` | El token todavía no tiene empresa |
| 403 | `SIN_PERMISO` | El rol no tiene Documentos en `ver` |
| 409 | `TAREA_EN_CURSO` | Ya se está sincronizando esta empresa (o lo propio de quien llama) |
| 429 | `SINCRONIZACION_RECIENTE` | Sin Administración en `editar`, antes de 5 minutos desde su última sincronización. Trae `Retry-After` (segundos) |

La espera se guarda en Redis (`rag:espera:<empresa>:<usuario>`, `SET NX PX`),
así que vale para todas las instancias de la API; si Redis no está o no
responde, se cuenta en la memoria de cada instancia.
