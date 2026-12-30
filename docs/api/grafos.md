# Grafo de conocimiento jurídico (`/grafos`)

Red de documentos, partes, cláusulas, normas, riesgos y casos de cada
empresa, con sus relaciones. Se arma a mano o automáticamente desde el
análisis de un documento con IA ([ia.md](ia.md)), y la app la dibuja como un
grafo interactivo.

Código: `backend/src/grafos/`. Pruebas: [docs/pruebas/backend/grafos.md](../pruebas/backend/grafos.md).

## Cómo encaja con el resto del backend

```mermaid
flowchart LR
  App["App Expo<br/>Escáner / Detalle del documento / Red"]
  subgraph API["API NestJS"]
    Guards["JwtAuthGuard → PermisosGuard<br/>módulo Documentos"]
    IA["IaService<br/>POST /ia/analizar-documento"]
    G["GrafosService"]
  end
  subgraph BD["PostgreSQL con RLS (rol leggal_api, app.tenant_id = tid)"]
    N["nodos_grafo"]
    A["aristas_grafo<br/>FK (tenant_id, origen_id/destino_id)"]
    Aud["auditoria"]
  end
  App -- "1. texto del documento" --> Guards --> IA
  IA -- "resumen, partes, fechas, riesgos" --> App
  App -- "2. analisis tal cual" --> Guards --> G
  G -- "una transacción" --> N & A & Aud
  App -- "3. GET /grafos/red" --> Guards --> G
  G -- "WITH RECURSIVE" --> A
  G -- "{ nodos, aristas }" --> App
```

| Pieza | Módulo | Papel |
|---|---|---|
| `JwtAuthGuard` | `auth` | Token válido; llena el contexto de RLS con `sub` y `tid` |
| `@RequierePermiso('documentos', …)` | `permisos` | `ver` para la red; `editar` para crear, generar y borrar |
| `ValidacionZodPipe` | `comun/validacion` | Cuerpos y query estrictos: `tenantId` (o cualquier campo desconocido) → 400 |
| `PrismaService` + RLS | `prisma` | Las dos tablas solo muestran y aceptan filas de la empresa del token |
| Llaves compuestas | migración `grafos_conocimiento` | Una arista solo puede unir nodos de su misma empresa, aun sin RLS |
| `filaAuditoria` | `auditoria` | Eventos `grafo.*`, solo con tipos, cifras e ids |
| `IaService` | `ia` | Produce el análisis que `generar-desde-analisis` convierte en nodos (la app los encadena) |

La empresa **siempre** sale del `tid` del token. El grafo usa el módulo
**Documentos** de la matriz de permisos: no se agregó un módulo nuevo porque
cambiaría la pantalla "Permisos por rol" de todas las empresas.

| Rol base | Documentos | En el grafo |
|---|---|---|
| Administrador, Abogado/a, Asistente legal | `editar` | Ve y edita |
| Contador/a, Solo lectura | `ver` | Solo ve la red (403 al escribir) |

## Modelo

**`nodos_grafo`**

| Campo | Qué es |
|---|---|
| `tipo` | `documento`, `persona`, `empresa`, `clausula`, `norma`, `riesgo` o `caso` |
| `etiqueta` | Lo que se muestra (hasta 200). Espacios repetidos se juntan |
| `etiquetaNormalizada` | Clave interna (no sale en la API): sin tildes, minúsculas, un espacio. **Única por empresa y tipo** en los nodos sin cliente, y **por cliente y tipo** en los de un cliente (dos índices únicos parciales) |
| `clienteId` | Opcional: cliente de la empresa dueño del nodo ([clientes.md](clientes.md)). `null` = nodo de la empresa entera (normas, plantillas y todos los nodos anteriores a esta columna). Ver [Por cliente](#por-cliente) |
| `descripcion` | Opcional, hasta 5 000 |
| `metadatos` | Objeto plano opcional (hasta 20 datos: texto ≤ 500, número, booleano o null) |
| `referenciaId` | Opcional: id del documento o caso de otro módulo (sin llave foránea: esos módulos aún no existen) |
| `creadoPorId` | Interno (no sale en la API): quién lo creó con `POST /grafos/nodos` o `generar-desde-analisis`. Es el alcance `propio` de [`POST /tasks/rag/sincronizar`](tareas.md#post-tasksragsincronizar). `null` en los nodos anteriores y si se borra la cuenta. Un nodo que ya existía conserva su autor |

**`aristas_grafo`**: `origenId → destinoId` (dirigida), `relacion` (`FIRMA`,
`REPRESENTA_A`, `CONTIENE_CLAUSULA`, `CITA_NORMA`, `TIENE_RIESGO`, `VENCE_EN`,
`RELACIONADO_CON`), `peso` (0 a 1000, por defecto 1) y `metadatos`. **Única
por (empresa, origen, destino, relación)**; sin bucles (origen ≠ destino).
Borrar un nodo borra sus aristas.

## Contrato

Todas las rutas piden:

```
Authorization: Bearer <tokenAcceso con empresa elegida>
Content-Type: application/json   (en POST)
```

Formas comunes en las respuestas:

```jsonc
// Nodo
{
  "id": "uuid", "tipo": "persona", "etiqueta": "María Pérez",
  "descripcion": null, "metadatos": { "rol": "arrendadora" } | null,
  "referenciaId": "uuid" | null,
  "clienteId": "uuid" | null,
  "creadoEn": "2026-12-13T10:00:00.000Z", "actualizadoEn": "2026-12-13T10:00:00.000Z"
}
// Arista
{
  "id": "uuid", "origenId": "uuid", "destinoId": "uuid",
  "relacion": "FIRMA", "peso": 1, "metadatos": null,
  "creadoEn": "2026-12-13T10:00:00.000Z"
}
```

### GET /grafos/red

Permiso: Documentos en `ver`.

| Query | Reglas |
|---|---|
| `clienteId` | Opcional, uuid de un cliente de la empresa. **Vista local**: solo los nodos de ese cliente, y el recorrido no sale de ellos. Un cliente de otra empresa: 400. Ver [Por cliente](#por-cliente) |
| `nodoCentralId` | Opcional, uuid. Sin él: los nodos más conectados de la empresa (después, los más recientes) |
| `profundidad` | 1 a 3, por defecto 2. Saltos desde el central, siguiendo las aristas **en los dos sentidos**. Se ignora sin central |
| `tipos` | Opcional, separados por coma (`persona,riesgo`). Con central, el recorrido **solo avanza por nodos de esos tipos** (el central siempre va), así la red no queda partida. Sin central, filtra los nodos |
| `limite` | 1 a 500, por defecto 100. Máximo de nodos; se quedan los más cercanos al central |

El recorrido es un `WITH RECURSIVE` en PostgreSQL dentro de la empresa del
token. Las aristas devueltas son solo las que unen dos nodos devueltos.

**200 OK**

```json
{
  "nodos": [
    { "id": "…", "tipo": "documento", "etiqueta": "Contrato de arrendamiento", "nivel": 0, "...": "…" },
    { "id": "…", "tipo": "persona", "etiqueta": "María Pérez", "nivel": 1, "...": "…" }
  ],
  "aristas": [
    { "id": "…", "origenId": "<María>", "destinoId": "<Contrato>", "relacion": "FIRMA", "peso": 1, "...": "…" }
  ],
  "totalNodos": 2,
  "totalAristas": 1,
  "truncado": false
}
```

`nivel`: saltos desde el central (0 = el central); `null` sin central.
`truncado: true` si había más nodos que `limite`.

### POST /grafos/nodos

Permiso: Documentos en `editar`.

```json
{
  "tipo": "persona",
  "etiqueta": "María Pérez",
  "descripcion": "Arrendadora",
  "metadatos": { "cedulaVerificada": true },
  "referenciaId": "6f1d4c2a-…"
}
```

Solo `tipo` y `etiqueta` son obligatorios. **Idempotente** por (empresa,
tipo, etiqueta normalizada), como `POST /tenants`:

- **201** `{ "nodo": {…}, "creado": true }`: se creó.
- **200** `{ "nodo": {…}, "creado": false }`: ya existía (por ejemplo
  `"  maria PÉREZ"`); se devuelve **sin cambios**.

### POST /grafos/aristas

Permiso: Documentos en `editar`.

```json
{ "origenId": "uuid", "destinoId": "uuid", "relacion": "FIRMA", "peso": 1, "metadatos": { "rol": "arrendataria" } }
```

- Si uno de los dos nodos no existe **o es de otra empresa**: **404
  `NO_ENCONTRADO`** (la API no distingue los dos casos).
- **201** `{ "arista": {…}, "creada": true }`.
- **200** `{ "arista": {…}, "creada": false }`: la misma relación entre los
  mismos nodos ya existía; se devuelve la que estaba, sin cambios. Se eligió
  idempotente (y no 409) para que la app pueda reintentar sin manejar un error.
- `origenId` igual a `destinoId`: 400 en `destinoId`.

### DELETE /grafos/nodos/:id

Permiso: Documentos en `editar`. Borra el nodo y todas sus aristas.

**200 OK**

```json
{ "id": "uuid", "eliminado": true, "aristasEliminadas": 2 }
```

Un id que no existe, que no es uuid o que es de otra empresa: 404 `NO_ENCONTRADO`.

### POST /grafos/generar-desde-analisis

Permiso: Documentos en `editar`. Convierte la salida de
`POST /ia/analizar-documento` en el subgrafo del documento, en **una sola
transacción**.

```json
{
  "tituloDocumento": "Contrato de arrendamiento Quito 2027",
  "documentoId": "uuid (opcional)",
  "analisis": {
    "resumen": "Contrato de arrendamiento de vivienda por un año...",
    "partes": [{ "nombre": "María Pérez", "rol": "arrendadora" }, "Inmobiliaria Andes S.A."],
    "fechasClave": [{ "fecha": "2027-01-31", "descripcion": "Vence el plazo" }],
    "riesgos": [{ "nivel": "alto", "descripcion": "No fija garantía" }]
  }
}
```

- `analisis` puede ser **la respuesta de la IA tal cual**: `recomendaciones`,
  `advertenciaLegal` y `tokensUsados` se ignoran. Cada parte puede ser texto o
  `{ nombre, rol }`. Las listas son opcionales (hasta 50 cada una).
- El cuerpo de afuera es estricto: `tenantId` → 400.

| Del análisis | Nodo | Arista |
|---|---|---|
| `tituloDocumento` + `resumen` | `documento` (descripción = resumen, `referenciaId` = `documentoId`) | — |
| Cada parte | `empresa` si el nombre parece persona jurídica (S.A., Cía. Ltda., SAS, Banco, GAD…); si no, `persona` | parte **FIRMA** → documento (`metadatos.rol`) |
| Cada riesgo | `riesgo` (etiqueta = texto recortado a 200, descripción = completo, `metadatos.nivel`) | documento **TIENE_RIESGO** → riesgo, `peso` 1/2/3 según bajo/medio/alto (otro nivel = medio) |
| Cada fecha clave | `clausula` con etiqueta `"<fecha> · <descripción>"` y `metadatos { fecha, evento: true }` | documento **VENCE_EN** → fecha |

Nada se duplica: los nodos se reutilizan por (tipo, etiqueta) —también los
creados a mano o por otro documento, que es lo que une los documentos entre
sí: la misma persona firma dos contratos— y las aristas por (origen,
destino, relación). Repetir la misma petición no cambia nada.

> Ojo: dos documentos distintos con el **mismo título** se juntan en un
> solo nodo. La app debe usar títulos distintivos (con fecha o número).

**200 OK**

```json
{
  "documento": { "id": "…", "tipo": "documento", "...": "…" },
  "nodos": ["el documento y todos los nodos que tocó el análisis"],
  "aristas": ["las aristas del análisis"],
  "totalNodos": 7,
  "totalAristas": 6,
  "nodosCreados": 7,
  "aristasCreadas": 6
}
```

### Errores

Formato común (`{ codigo, mensaje, campos? }`).

| Estado | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Campo o parámetro faltante, desconocido (también `tenantId`), de más largo o fuera de rango. `campos` dice cuál. También `clienteId` que no es de la empresa (`campos.clienteId`) y una arista entre nodos de clientes distintos (`campos.destinoId`) |
| 401 | `NO_AUTENTICADO` / `TOKEN_*` / `SESION_REVOCADA` | Sin token, vencido o sesión cerrada |
| 403 | `EMPRESA_NO_ELEGIDA` | El token no tiene empresa |
| 403 | `SIN_ACCESO_EMPRESA` | La membresía ya no está activa |
| 403 | `SIN_PERMISO` | Documentos en `ninguno` (red) o en `ver` (escribir) |
| 404 | `NO_ENCONTRADO` | Nodo central, nodo de una arista o nodo a borrar que no existe o es de otra empresa. En la vista local, también un nodo central que no es de ese cliente |

## Por cliente

Cada nodo puede pertenecer a un cliente de la empresa (`clienteId`) o a la
empresa entera (`null`). Así cada cliente tiene su grafo, sin perder la
consulta global de la empresa.

| Qué | Cómo funciona |
|---|---|
| Crear (`POST /grafos/nodos`, `generar-desde-analisis`) | `clienteId` opcional. Se revisa que sea de la empresa del token (si no, 400 en `campos.clienteId`, sin crear nada). En el análisis, **todo** el subgrafo (documento, partes, riesgos, fechas) queda a nombre del cliente |
| Duplicados | La misma etiqueta en dos clientes son dos nodos; en el mismo cliente (o sin cliente) se reutiliza como siempre. Un nodo de un cliente nunca se reutiliza para otro |
| Vista local (`GET /grafos/red?clienteId=`) | Solo los nodos de ese cliente: ni los de otros clientes ni los de la empresa entera. El recorrido desde un nodo central tampoco sale de ellos |
| Vista de la empresa (`GET /grafos/red` sin `clienteId`) | Todos los nodos de la empresa, de todos sus clientes y sin cliente. Nunca de otra empresa |
| Aristas | Origen y destino tienen que ser de la empresa (si no, 404). Dos nodos de **clientes distintos** no se unen (400 en `campos.destinoId`). Un nodo de un cliente sí se une a uno de la empresa entera (una norma que cita su contrato) |
| Asistente de IA (RAG) | `POST /ia/consultar` busca en **todo** el grafo de la empresa, de todos sus clientes, sin pedir un `clienteId` ([ia.md](ia.md)). Filtra por la empresa del token y, aunque el filtro faltara, RLS no deja ver nodos de otra |
| Nodos anteriores | Quedan con `clienteId: null` (de la empresa) y `creado_por_id` como estaba: el alcance `propio` y `empresa` de la sincronización del RAG no cambia |

En la base, la llave compuesta `(tenant_id, cliente_id) → clientes(tenant_id,
id)` impide apuntar a un cliente de otra empresa aunque el código fallara, y
el índice `(tenant_id, cliente_id)` sirve a la vista local.

## Normativa base

Para que el asistente no arranque vacío, cada empresa puede recibir un
conjunto inicial y breve de normativa ecuatoriana como nodos `norma`:
Constitución, COGEP, Código del Trabajo y LOPDP (29 nodos y 36 relaciones en
la versión 1). Los textos están en
`backend/src/grafos/normativa-base/normativa-ecuador.ts`.

```bash
# desde backend/
npm run db:seed:normativa                          # todas las empresas
npm run db:seed:normativa -- --tenant <uuid>       # una sola empresa
SEED_TENANT_ID=<uuid> npm run db:seed:normativa    # lo mismo, por variable
```

| Qué | Cómo funciona |
|---|---|
| Idempotente | `INSERT ... ON CONFLICT` sobre el índice único de los nodos de la empresa. La segunda corrida no crea, no actualiza ni duplica nada (ni cambia `actualizado_en`). Las aristas usan `ON CONFLICT DO NOTHING` |
| Nodos de la empresa | `cliente_id` y `creado_por_id` quedan en `null`: entran en la búsqueda global del RAG (`POST /ia/consultar`) y en el alcance `empresa` de `POST /tasks/rag/sincronizar`, nunca en el `propio` de nadie. No salen en la vista local de un cliente |
| RLS | El script escribe con el rol de la API (`leggal_api`) y fija `app.tenant_id` en la transacción de cada empresa, así que PostgreSQL rechaza cualquier fila de otra. A diferencia de `npm run db:seed`, no se salta RLS |
| Marca | `metadatos.origen = "normativa_base"`, más `version`, `cuerpo`, `articulos` y un `aviso` de que es un resumen orientativo. La app puede mostrar un distintivo con `origen` |
| Cambiar un texto | Se edita el archivo y se sube `VERSION_NORMATIVA_BASE`. El seed actualiza solo los nodos con `origen = "normativa_base"` cuyo texto cambió |
| Normas propias | Si la empresa ya tenía una norma con la misma etiqueta (creada por alguien), no se toca y se cuenta como "respetada" |
| Empresas nuevas | Hoy no la reciben solas: hay que correr el seed con su `tenant_id` |

Son resúmenes para orientar la búsqueda, no el texto oficial: la respuesta de
la IA debe pedir verificar el artículo vigente en el Registro Oficial.

## Bitácora

Eventos en [auditoria.md](auditoria.md): `grafo.crear_nodo`,
`grafo.crear_arista`, `grafo.eliminar_nodo` y `grafo.generar_desde_analisis`.
Solo tipos, cifras e ids: **nunca** etiquetas, nombres, riesgos ni el resumen
(son datos de clientes). Reutilizar un nodo o una arista que ya existía no
deja evento. Con cliente, `grafo.crear_nodo` y `grafo.generar_desde_analisis`
guardan también su `clienteId` (el id, nunca el nombre).

## Cómo lo dibuja la app (d3-force + react-native-svg)

Ninguna de las dos librerías está instalada todavía en `frontend/`: al
agregarlas, registrarlas en `docs/procesos/dependencias.md` (versión exacta).

1. **Pedir la red**: `GET /grafos/red?nodoCentralId=<documento>&profundidad=2`
   desde el detalle de un documento, o sin central para la vista general.
2. **Copiar** antes de simular: d3 modifica los objetos (agrega `x`, `y`,
   `vx`, `vy` y cambia `source`/`target` por los nodos).

   ```ts
   const nodos = red.nodos.map((n) => ({ ...n }));
   const enlaces = red.aristas.map((a) => ({ ...a, source: a.origenId, target: a.destinoId }));
   const simulacion = forceSimulation(nodos)
     .force('enlaces', forceLink(enlaces).id((n) => n.id).strength((e) => 0.2 * e.peso))
     .force('carga', forceManyBody().strength(-120))
     .force('centro', forceCenter(ancho / 2, alto / 2))
     .stop();
   simulacion.tick(300); // posiciones finales, sin animar en el hilo de JS
   ```
3. **Dibujar** con `react-native-svg`: `<Line>` por enlace (grosor según
   `peso`, color según `relacion`) y `<G>` con `<Circle>` + `<Text>` por nodo
   (color según `tipo`, borde más grueso si `nivel === 0`).
4. **Tocar un nodo** → volver a pedir la red con ese `nodoCentralId`.
5. Si `truncado` es `true`, mostrar "Hay más relaciones" y ofrecer filtrar por
   `tipos` o subir `limite`.

| Pantalla | Rutas |
|---|---|
| Escáner / Análisis de contratos | `POST /ia/analizar-documento` → botón "Agregar al grafo" → `POST /grafos/generar-desde-analisis` con la respuesta |
| Detalle de documento o caso | `GET /grafos/red?nodoCentralId=…` |
| Red de la empresa | `GET /grafos/red` (sin central), filtros por `tipos` |
| Edición manual (solo con Documentos en `editar`) | `POST /grafos/nodos`, `POST /grafos/aristas`, `DELETE /grafos/nodos/:id`; ocultar los botones si `/auth/me` dice `ver` |

## Pendiente

- Llave foránea de `referenciaId` cuando existan las tablas de documentos y casos.
- Generar el grafo en una cola BullMQ si el análisis pasa a procesarse en segundo plano.
- Editar un nodo (etiqueta, descripción) y borrar una arista sola.
