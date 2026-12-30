# Asistente de IA (`/ia`)

Consultas legales, análisis de documentos y redacción de escritos con un
modelo de lenguaje (Gemini por defecto), para abogados de Ecuador. Cada
respuesta correcta deja una fila en `consumos_ia` (tokens y tiempo, sin texto)
y un evento en la bitácora.

Código: `backend/src/ia/`. Pruebas: [docs/pruebas/backend/ia.md](../pruebas/backend/ia.md).

## Cómo encaja con el resto del backend

```mermaid
flowchart LR
  App["App Expo<br/>(Chat, Escáner, Redactor, Panel de consumo)"]
  subgraph API["API NestJS"]
    Jwt["JwtAuthGuard<br/>token válido, sesión abierta"]
    Perm["PermisosGuard<br/>membresía activa + permiso<br/>(caché en Redis)"]
    Pipe["ValidacionZodPipe<br/>cuerpo y tamaños"]
    Svc["IaService"]
    Lim["AlmacenLimites (Redis)<br/>por persona y por empresa"]
    Prov["ProveedorIa<br/>OpenAI compatible o simulado"]
  end
  Gemini["Gemini<br/>(API compatible con OpenAI)"]
  subgraph BD["PostgreSQL con RLS (rol leggal_api)"]
    Cons["consumos_ia"]
    Aud["auditoria"]
  end
  App -- "Bearer JWT (sub, sid, tid)" --> Jwt --> Perm --> Pipe --> Svc
  Svc --> Lim
  Svc --> Prov --> Gemini
  Svc -- "una transacción,<br/>app.tenant_id = tid" --> Cons
  Svc --> Aud
```

| Pieza | Módulo | Papel en la IA |
|---|---|---|
| `JwtAuthGuard` | `auth` | Exige el token y llena el contexto de RLS con `sub` y `tid` |
| `@RequierePermiso` / `PermisosGuard` | `permisos` | Asistente IA (`asistente_ia`) en `editar` para las tres operaciones; Administración (`administracion`) en `ver` para el consumo |
| `ValidacionZodPipe` | `comun/validacion` | Cuerpo estricto: campos desconocidos (también `tenantId`) dan 400 |
| `AlmacenLimites` | `comun/limite` | El mismo almacén en Redis del límite global, con claves `ia:usuario:<id>` y `ia:empresa:<id>` |
| `PrismaService` + RLS | `prisma` | `consumos_ia` solo muestra y acepta filas de la empresa del token |
| `filaAuditoria` | `auditoria` | Eventos `ia.*` con entidad `consumo_ia`, solo con números |
| `ENTORNO` | `config` | `IA_*` validadas al arrancar; en producción falta la clave → no arranca |
| `ProveedorIa` (token `PROVEEDOR_IA`) | `ia` | Interfaz: `ProveedorGemini` (API nativa, con `fetch`), `ProveedorOpenAiCompatible` (SDK `openai`) o `ProveedorSimulado` |
| `RagService` | `ia` | Busca en el grafo de la empresa los nodos que tienen que ver con la consulta (ver [RAG interno](#rag-interno)) |

La empresa **siempre** sale del `tid` del token, nunca del cuerpo.

### Proveedor

`ProveedorIa` es una interfaz con `nombre`, `modelo`, `buscaEnWeb` y
`completar(peticion)`. `IaModule` elige la implementación al arrancar:

- **`ProveedorGemini`**: si `IA_BASE_URL` es de
  `generativelanguage.googleapis.com`. Llama a la API nativa
  (`POST /v1beta/models/{IA_MODELO}:generateContent`) con la clave en la
  cabecera `x-goog-api-key`, nunca en la URL. De `IA_BASE_URL` solo toma el
  host y la versión, así que la URL de antes (`…/v1beta/openai/`) sigue
  sirviendo. Es la única que acepta la herramienta `google_search`
  (`buscaEnWeb = true`). Las partes de razonamiento del modelo (`thought`)
  no van en la respuesta, pero sus tokens cuentan como salida.
- **`ProveedorOpenAiCompatible`**: SDK `openai` apuntando a `IA_BASE_URL`,
  para Groq, OpenRouter o un servidor local. Sin búsqueda web
  (`buscaEnWeb = false`).
- Ninguno reintenta solo (`maxRetries: 0` en el SDK): un reintento escondido
  duplicaría el gasto y el tiempo de espera de la persona.
- **`ProveedorSimulado`**: si falta `IA_API_KEY` o `IA_MOCK=true`. No sale a
  internet, responde siempre igual a la misma entrada y nunca repite el texto
  recibido. Lo usan las pruebas y quien desarrolla sin clave. En producción no
  se permite.

Cambiar de proveedor = otra clase que implemente `ProveedorIa` y registrarla
en `crearProveedorIa` (`ia.module.ts`).

### Variables de entorno

| Variable | Por defecto | Qué hace |
|---|---|---|
| `IA_API_KEY` | — | Clave del proveedor (Google AI Studio). Sin ella, simulado. **Obligatoria en producción** |
| `IA_MOCK` | `false` | `true` fuerza el simulado aunque haya clave. Prohibido en producción |
| `IA_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai/` | Con Gemini, solo se usan el host y la versión (API nativa). Con otro host, URL compatible con OpenAI |
| `IA_MODELO` | `gemini-3.5-flash` | Modelo. `gemini-2.5-flash` responde 404 con claves nuevas. Si `gemini-3.5-flash` tarda 30–60 s o responde 503 por demanda, `gemini-3.5-flash-lite` responde en 1–2 s |
| `IA_MODELO_VOZ` | `gemini-2.5-flash-preview-tts` | Modelo de voz de `POST /ia/tts` (Gemini con salida de audio). Usa la misma `IA_API_KEY`; con un `IA_BASE_URL` que no es de Gemini no hay voz |
| `IA_TIEMPO_MAXIMO_MS` | `60000` | Tiempo máximo por llamada (1 000 a 300 000) |
| `IA_LIMITE_USUARIO_POR_MINUTO` | `10` | Peticiones de IA por persona y minuto |
| `IA_LIMITE_EMPRESA_POR_MINUTO` | `60` | Peticiones de IA por empresa y minuto |

## Contrato

Todas las rutas piden:

```
Authorization: Bearer <tokenAcceso con empresa elegida>
Content-Type: application/json   (en los POST)
```

Las respuestas de las tres operaciones incluyen `advertenciaLegal`, que pone
el servidor (no el modelo) para que siempre esté:

> Respuesta generada por IA con fines orientativos. No reemplaza el criterio
> de un abogado: revísala antes de usarla con un cliente o ante una autoridad.

`tokensUsados` = tokens de entrada + salida de esa petición (lo que informa el
proveedor; si no informa, una estimación de 4 caracteres por token).

### POST /ia/consultar

Permiso: Asistente IA en `editar`.

| Campo | Tipo | Reglas |
|---|---|---|
| `consulta` | string | Obligatorio, 1 a 4 000 caracteres (sin contar espacios de los extremos) |
| `contexto` | string | Opcional, hasta 20 000. Datos del caso |
| `historial` | `{ rol: "usuario" \| "asistente", contenido }[]` | Opcional, hasta 20 mensajes de hasta 4 000 c/u, del más viejo al más nuevo |
| `buscarActualizado` | boolean | Opcional, `false` por defecto. `true`: busca en internet en vez de en la base interna (ver abajo) |

Dos modos:

- **`rag_interno`** (por defecto): responde **solo** con los nodos del grafo
  de la empresa que tienen que ver con la consulta, más `contexto`. Si no
  alcanzan, lo dice ("No encuentro esto en la base interna de tu despacho"),
  no da artículos ni plazos y la respuesta trae
  `sugerirBusquedaActualizada: true`. Ver [RAG interno](#rag-interno).
- **`busqueda_actualizada`** (`buscarActualizado: true`): Gemini busca en
  Google y responde con lo que encuentra. **Solo se manda la consulta**: ni
  `contexto`, ni `historial`, ni nodos del grafo, porque el modelo arma las
  búsquedas con lo que recibe y esos datos (nombres de clientes, cédulas)
  terminarían en Google Search. Con un proveedor que no busca en internet,
  503 `IA_BUSQUEDA_NO_DISPONIBLE` (sin gastar cupo).

```json
{
  "consulta": "¿Cuál es el plazo para apelar una sentencia civil en Ecuador?",
  "historial": [
    { "rol": "usuario", "contenido": "Hola" },
    { "rol": "asistente", "contenido": "Hola, ¿en qué te ayudo?" }
  ]
}
```

**200 OK**

```json
{
  "respuesta": "Según el COGEP art. 256 [1], el término para apelar ...",
  "advertenciaLegal": "Respuesta generada por IA con fines orientativos. ...",
  "tokensUsados": 212,
  "modo": "rag_interno",
  "fuentes": [
    { "titulo": "COGEP art. 256 (norma)", "url": null, "origen": "bd_interna" }
  ],
  "sugerirBusquedaActualizada": false
}
```

| Campo | Qué es |
|---|---|
| `modo` | `rag_interno` o `busqueda_actualizada` |
| `fuentes` | `rag_interno`: los nodos que se le dieron al modelo (`origen: "bd_interna"`, `url: null`); vacío si el modelo dijo que no le alcanzaron. `busqueda_actualizada`: las páginas que Google usó (`origen: "web"`), sin repetir y hasta 8. La `url` es de Google (`vertexaisearch.cloud.google.com`) y redirige a la página; `titulo` suele ser el dominio |
| `sugerirBusquedaActualizada` | `true` si la base interna no alcanzó: no había nodos o el modelo lo dijo. La app puede ofrecer "Buscar información actualizada" y repetir la consulta con `buscarActualizado: true` |

Los tres campos nuevos se **agregan**: `respuesta`, `advertenciaLegal` y
`tokensUsados` siguen iguales, así que la app de hoy no se rompe.

#### RAG interno

1. `RagService` saca de la consulta las palabras útiles (solo letras y
   números, con y sin tildes) y las busca con `to_tsquery('spanish', …)` en
   `nodos_grafo.busqueda`, con el índice GIN `(tenant_id, busqueda)`. Trae
   hasta 6 nodos, ordenados por `ts_rank_cd`, con hasta 5 relaciones cada uno
   y 1 500 caracteres de descripción.
2. El `WHERE` filtra por la empresa del token y, además, RLS no deja ver
   nodos de otra empresa. La búsqueda es **global dentro de la empresa**:
   entran los nodos de todos sus clientes y los de la empresa entera, sin
   pedir un `clienteId` ([grafos.md](grafos.md#por-cliente)).
3. Los nodos van en las instrucciones de sistema, numerados (`[1]`, `[2]`…)
   y **entre delimitadores** `<<< >>>`: pueden venir de un documento del
   cliente y no deben leerse como órdenes.
4. Si no alcanzan, el modelo termina con la marca
   `[[SIN_CONTEXTO_SUFICIENTE]]`. El servidor la quita y marca
   `sugerirBusquedaActualizada`: la app no tiene que adivinar por el texto.

`busqueda` es un `tsvector` que llena un trigger en cada INSERT o UPDATE del
nodo (etiqueta con peso A, con y sin tildes; descripción con peso B). No hay
nada que "sincronizar" a mano: se actualiza solo. La revisión de las 03:00 y
`POST /tasks/rag/sincronizar` solo comprueban que esté sano
([tareas.md](tareas.md)). No hay embeddings: la búsqueda es por palabras, no
por significado.

Para que una empresa nueva no empiece con el grafo vacío existe la
[normativa base](grafos.md#normativa-base) (Constitución, COGEP, Código del
Trabajo y LOPDP): nodos `norma` de la empresa que este RAG encuentra como
cualquier otro. Se siembran con `npm run db:seed:normativa`.

### POST /ia/analizar-documento

Permiso: Asistente IA en `editar`.

| Campo | Tipo | Reglas |
|---|---|---|
| `titulo` | string | Opcional, hasta 200 |
| `tipoDocumento` | string | Opcional, hasta 100 (`contrato`, `sentencia`...) |
| `contenido` | string | Obligatorio, 1 a 50 000. El texto ya extraído del PDF o la foto |

**200 OK**

```json
{
  "resumen": "Contrato de arrendamiento de vivienda por un año...",
  "partes": [{ "nombre": "María Pérez", "rol": "arrendadora" }],
  "fechasClave": [{ "fecha": "2027-01-01", "descripcion": "Inicio del plazo" }],
  "riesgos": [{ "descripcion": "No fija garantía", "nivel": "medio" }],
  "recomendaciones": ["Agregar cláusula de garantía"],
  "advertenciaLegal": "...",
  "tokensUsados": 767
}
```

`nivel` es `bajo`, `medio` o `alto`. El modelo devuelve JSON; si un elemento
de una lista viene mal se descarta, y un `nivel` desconocido pasa a `medio`.
Si falta el `resumen` o el JSON no se puede leer, responde `502` (el consumo
igual se registra, porque el proveedor ya cobró).

### POST /ia/redactar

Permiso: Asistente IA en `editar`.

| Campo | Tipo | Reglas |
|---|---|---|
| `tipoEscrito` | string | Obligatorio, hasta 100 (`demanda de alimentos`...) |
| `jurisdiccion` | string | Opcional, hasta 100. Por defecto `Ecuador` |
| `instrucciones` | string | Obligatorio, 1 a 4 000 |
| `datosPartes` | objeto `{ clave: valor }` | Opcional, hasta 20 datos; claves hasta 60, valores hasta 500 |

```json
{
  "tipoEscrito": "demanda de alimentos",
  "instrucciones": "Para un niño de 5 años, padre con ingresos de 900 USD.",
  "datosPartes": { "actora": "María Pérez", "demandado": "Juan Torres" }
}
```

**200 OK**

```json
{
  "borrador": "SEÑOR JUEZ DE LA UNIDAD JUDICIAL ...",
  "notasRevision": ["Confirmar el domicilio del demandado"],
  "advertenciaLegal": "...",
  "tokensUsados": 1530
}
```

Donde falta un dato, el modelo deja un marcador entre corchetes (por ejemplo
`[NOMBRE DEL JUEZ]`) en vez de inventarlo, y lo anota en `notasRevision`.

### POST /ia/tts

Permiso: Asistente IA en `editar`, como el chat. Lee un texto en voz alta con
**Gemini TTS** y devuelve el audio. Usa la misma `IA_API_KEY` que el chat y el
modelo `IA_MODELO_VOZ`. Cuenta para el mismo límite por minuto, se registra
en `consumos_ia` (operación `sintetizar_voz`) y en la bitácora
(`ia.sintetizar_voz`, sin el texto).

**Cuerpo**

| Campo | Obligatorio | Qué es |
|---|---|---|
| `texto` | Sí | Lo que se lee, de 1 a 2 000 caracteres. El tope cuida la cuota |
| `voz` | No | Una de las 30 voces de Gemini (`Kore`, `Puck`, `Charon`…; lista en `GET /users/me/voice`). Sin valor, la del perfil o `Kore` |
| `velocidad` | No | De `0.5` a `2` (dos decimales). Sin valor, la del perfil o `1` |

```json
{ "texto": "El término para apelar es de diez días.", "voz": "Puck", "velocidad": 1.25 }
```

**200 OK**: el cuerpo es el audio, no un JSON.

| Cabecera | Valor |
|---|---|
| `Content-Type` | `audio/wav`: PCM de 16 bits, mono, 24 kHz. Lo reproducen el navegador, Android e iOS |
| `X-Voz` | La voz usada |
| `X-Velocidad-Voz` | La velocidad pedida. **No va dentro del audio**: Gemini no tiene un parámetro exacto de velocidad, así que la aplica el reproductor (`playbackRate` en la web, `rate` en `expo-audio`) |
| `X-Duracion-Audio-Ms` | Duración del audio a velocidad 1 |
| `X-Tokens-Usados` | Tokens de entrada más salida |
| `Cache-Control` | `no-store`: puede leer datos de un cliente |

CORS expone estas cabeceras para la app web.

Errores: los de la tabla de abajo. Además, `503 IA_VOZ_NO_DISPONIBLE` si el
servidor no tiene voz: sin `IA_API_KEY`, o con un proveedor de chat que no es
Gemini. La API arranca igual; solo esta ruta responde 503, sin gastar cupo.
Con `IA_MOCK=true` (pruebas y CI) responde un tono corto simulado.

### GET /ia/consumo

Permiso: Administración en `ver` (de los roles base, el Administrador). El
mes en curso de la empresa del token, en hora de Ecuador.

**200 OK**

```json
{
  "periodo": {
    "desde": "2026-12-01T00:00:00-05:00",
    "hasta": "2027-01-01T00:00:00-05:00",
    "zonaHoraria": "America/Guayaquil"
  },
  "peticiones": 3,
  "tokensEntrada": 900,
  "tokensSalida": 600,
  "tokensTotales": 1500,
  "porOperacion": [
    { "operacion": "consultar", "peticiones": 2, "tokensEntrada": 400, "tokensSalida": 200, "tokensTotales": 600 },
    { "operacion": "analizar_documento", "peticiones": 1, "tokensEntrada": 500, "tokensSalida": 400, "tokensTotales": 900 },
    { "operacion": "redactar", "peticiones": 0, "tokensEntrada": 0, "tokensSalida": 0, "tokensTotales": 0 },
    { "operacion": "sintetizar_voz", "peticiones": 0, "tokensEntrada": 0, "tokensSalida": 0, "tokensTotales": 0 }
  ]
}
```

`hasta` no se incluye. `porOperacion` trae siempre las cuatro, aunque estén en 0.

### Errores

Formato común de la API (`{ codigo, mensaje, campos? }`).

| Estado | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Falta un campo, se pasa de tamaño o trae un campo desconocido. `campos` dice cuál |
| 401 | `NO_AUTENTICADO` | Sin token, vencido o sesión cerrada |
| 403 | `EMPRESA_NO_ELEGIDA` | El token todavía no tiene empresa |
| 403 | `SIN_ACCESO_EMPRESA` | La membresía ya no está activa |
| 403 | `SIN_PERMISO` | El rol no tiene Asistente IA en `editar` (o Administración en `ver` para el consumo) |
| 429 | `DEMASIADOS_INTENTOS` | Pasó el límite por persona o por empresa. Cabecera `Retry-After` en segundos |
| 502 | `IA_ERROR_PROVEEDOR` | El proveedor falló (401/403 de clave, 404 de modelo, otros 5xx, respuesta bloqueada o vacía) o devolvió algo ilegible |
| 503 | `IA_NO_DISPONIBLE` | No respondió dentro de `IA_TIEMPO_MAXIMO_MS`, no hubo conexión o respondió 503 por demanda (en ese caso `Retry-After: 10`) |
| 503 | `IA_BUSQUEDA_NO_DISPONIBLE` | `buscarActualizado: true` con un proveedor que no busca en internet (no es Gemini) |
| 503 | `IA_VOZ_NO_DISPONIBLE` | `POST /ia/tts` en un servidor sin voz: sin `IA_API_KEY` o con un proveedor de chat que no es Gemini |
| 503 | `IA_CUOTA_AGOTADA` | El proveedor respondió 429 (cuota de la clave). `Retry-After` con su valor, o 60 |

Las fallas del proveedor no dejan fila en `consumos_ia` (salvo la respuesta
ilegible de arriba) y quedan en el log del servidor con el motivo, sin texto.

## Datos y bitácora

`consumos_ia` (migración `20261213035949_consumos_ia`):

| Columna | Qué guarda |
|---|---|
| `id` | uuid |
| `tenant_id` | Empresa del token (borrar la empresa borra sus consumos) |
| `usuario_id` | Quién pidió (nulo si se borra la cuenta: el consumo sigue contando) |
| `operacion` | `consultar`, `analizar_documento` o `redactar` |
| `proveedor`, `modelo` | Por ejemplo `gemini` y `gemini-3.5-flash` |
| `tokens_entrada`, `tokens_salida`, `duracion_ms` | Números ≥ 0 (CHECK en la base) |
| `creado_en` | timestamptz |

RLS: leer y agregar solo en la empresa del contexto; `leggal_api` no tiene
UPDATE ni DELETE ([rls.md](rls.md)). El consumo y su evento `ia.<operacion>`
se escriben en la misma transacción ([auditoria.md](auditoria.md)).

**Nunca se guarda el texto** de la consulta, del documento ni de la respuesta:
ni en `consumos_ia`, ni en la bitácora, ni en los logs. La app es la que
conserva la conversación si hace falta.

## Seguridad del prompt

- El texto de la persona va entre marcas `<<< >>>` y las instrucciones del
  sistema dicen que es dato, no órdenes (reduce la inyección de instrucciones
  desde un documento).
- `temperature` 0.2 y tope de salida: 2 048 tokens en consultas, 8 192 en
  análisis y redacción.
- El modelo puede equivocarse o inventar artículos (en la prueba de humo citó
  un plazo dudoso del COGEP). Por eso la `advertenciaLegal` va siempre y la
  app debe mostrarla.

## Cómo lo usará el frontend

| Pantalla (app Expo) | Endpoint | Notas |
|---|---|---|
| **Chat asistente** (pestaña IA) | `POST /ia/consultar` | La app guarda los mensajes y manda los últimos 20 en `historial` (`usuario`/`asistente`). Mostrar `advertenciaLegal` debajo de cada respuesta. Si el rol no tiene permiso (403), ocultar la pestaña usando la matriz de `/auth/me` |
| **Escáner / Análisis de contratos** | `POST /ia/analizar-documento` | La app (o un futuro endpoint de archivos) pasa el PDF o la foto a texto y manda `contenido`. Pintar `partes`, `fechasClave` (para agendar en Calendario), `riesgos` con color por `nivel` y `recomendaciones` |
| **Redactor de escritos** | `POST /ia/redactar` | Formulario con tipo de escrito, jurisdicción, instrucciones y datos de las partes. Mostrar el `borrador` editable con los marcadores `[...]` resaltados y la lista de `notasRevision` |
| **Panel de consumo** (Más → Empresa) | `GET /ia/consumo` | Solo para quien tiene Administración. Totales del mes y barras por operación |

Comportamiento común en la app:

- `429` → mensaje "Espera un momento" con cuenta regresiva de `Retry-After`.
- `503` → "El asistente no está disponible, intenta de nuevo"; botón de reintento.
- `502` → "No se pudo generar la respuesta"; reintento manual.
- Las peticiones pueden tardar varios segundos: indicador de carga y tiempo
  de espera del cliente mayor que `IA_TIEMPO_MAXIMO_MS`.

## Pendiente

- **Colas (BullMQ)**: la regla del backend pide el trabajo pesado en colas. El
  análisis de hoy es síncrono porque recibe texto ya extraído y responde en
  segundos. Cuando lleguen PDF grandes, OCR o embeddings, pasar a un trabajo
  en cola con un endpoint de estado.
- **Aprobar IA** (`aprobar_ia`): el módulo existe en la matriz de permisos;
  servirá para que un abogado apruebe un borrador antes de enviarlo.
- **Embeddings (pgvector)**: el RAG busca por palabras. Para buscar por
  significado haría falta una tabla de fragmentos con vectores, la API de
  embeddings y un trabajo en cola que los calcule.
- **Documentos y leyes**: el RAG solo lee el grafo, porque todavía no hay
  tablas de documentos ni de normas. Cuando existan, se suman a
  `RagService.buscar`.
- **Tope mensual por plan**: hoy solo se mide; `consumos_ia` ya tiene lo
  necesario para cortar por tokens al mes.
