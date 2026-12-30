# Pruebas: asistente de IA

> Contrato que se prueba: [`docs/api/ia.md`](../../api/ia.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-12 · Rama: `feat/ia-modulo-base` · Responsable: Joel
Actualizado: 2026-12-16 · Rama: `feat/ia-rag-cron` (RAG interno, búsqueda web y Gemini nativo)

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/ia/ia.spec.ts` | 44 | ✅ |
| Unitarias | `src/ia/proveedor-gemini.spec.ts` | 14 | ✅ |
| E2E (PostgreSQL real) | `test/ia.e2e-spec.ts` | 33 | ✅ |
| Humo (Gemini real, manual) | `test/ia-real.humo-spec.ts` | 3 | ⏳ pendiente de correr con la API nueva |

En las unitarias y las e2e **no se llama a ningún proveedor real**:
`test/entorno-pruebas.ts` fija `IA_MOCK=true` y la API usa el proveedor
simulado. Las fallas del proveedor se prueban con el `ProveedorOpenAiCompatible`
y el `ProveedorGemini` reales apuntando a un servidor HTTP local que responde
lento, 429, 503 o 500. En las unitarias de Gemini, `fetch` va simulado. Todo
cuelga de `@pruebas-ia.leggal.test` y se borra al terminar.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Variables `IA_*` | Valores por defecto (Gemini, `gemini-3.5-flash`, 60 s, 10 y 60 por minuto); `IA_MOCK` acepta `true`/`false`; límites de rango |
| Producción | Sin `IA_API_KEY` o con `IA_MOCK=true` no arranca, y el mensaje no muestra la clave |
| Elección del proveedor | Sin clave o con `IA_MOCK` → simulado; con clave y URL de Gemini → Gemini nativo (`buscaEnWeb`); con otra URL → compatible con OpenAI (sin búsqueda web) |
| Nombre del proveedor | Por el host de `IA_BASE_URL`: `gemini`, `groq`, `openrouter`, `openai` u otro |
| Proveedor simulado | Misma entrada → misma salida; nunca repite el texto recibido; JSON válido en análisis y redacción |
| Proveedor compatible | Manda modelo, mensajes con roles de OpenAI, `max_tokens`, `response_format` JSON cuando hace falta; lee el `usage` o lo estima; contenido vacío → falla |
| Traducción de errores del SDK | Sin conexión o tiempo agotado → `tiempo`; 429 → `cuota` con `retry-after`; 503 → `saturado`; otro estado → `externo` |
| Gemini nativo: URL y cuerpo | Host y versión salen de `IA_BASE_URL` (también de la URL `…/openai/`); `systemInstruction`, roles `user`/`model`, `responseMimeType` JSON y `google_search` solo cuando hacen falta |
| Gemini nativo: respuesta | La clave va en `x-goog-api-key` y nunca en la URL; las partes `thought` no salen en el texto pero sus tokens suman a la salida; sin `usageMetadata` estima; vacía o bloqueada (`MAX_TOKENS`, `SAFETY`) → `externo` |
| Gemini nativo: fuentes web | Lee `groundingMetadata.groundingChunks`, sin repetir y sin trozos vacíos |
| Gemini nativo: errores | 429 → `cuota` con `retryDelay` de Google o `Retry-After`; 503 → `saturado`; 401, 403, 404 y 500 → `externo`; sin conexión o tiempo agotado → `tiempo`; cuerpo que no es JSON → `externo`. El error nunca trae la clave |
| Términos del RAG | Solo letras y números (nada que `to_tsquery` lea como operador), con y sin tildes, hasta 16; `null` si no queda ninguna palabra útil |
| Instrucciones del RAG | Los nodos van numerados, entre `<<< >>>`, con sus relaciones y la marca `[[SIN_CONTEXTO_SUFICIENTE]]`; sin nodos, lo dice; en búsqueda web solo va la consulta; la marca se quita de la respuesta |
| Esquemas | Tamaños máximos, campos desconocidos, `jurisdiccion` por defecto `Ecuador`, tope de 20 datos de partes |
| Lectura del JSON del modelo | Quita ```` ```json ````; descarta elementos mal formados; `nivel` desconocido → `medio`; sin resumen → error |
| Instrucciones | El texto de la persona va entre `<<< >>>`, también el historial y el contexto |
| Mes en Ecuador | Límites del mes a las 05:00 UTC, también en diciembre → enero |
| `IaService` | Guarda consumo y evento sin texto; revisa primero el límite de la persona; 503/502 según el motivo (también `saturado` → 503 con `Retry-After: 10`); JSON inválido → 502 **con** consumo registrado; el consumo suma por operación |
| `IaService`: modos de consultar | Con nodos → `rag_interno` con fuentes `bd_interna` y sin sugerir buscar; sin nodos → `sugerirBusquedaActualizada`; si el modelo pone la marca → se quita, se sugiere buscar y no se listan los nodos; búsqueda web → `buscarEnWeb`, sin contexto ni historial y con fuentes `web`; proveedor sin búsqueda web → 503 `IA_BUSQUEDA_NO_DISPONIBLE` sin gastar cupo; la bitácora guarda `modo` y cuántos nodos, nunca sus etiquetas |

## E2E

| Caso | Esperado |
|---|---|
| Sin token en las 4 rutas | 401 |
| Token sin empresa | 403 `EMPRESA_NO_ELEGIDA` |
| Contador (Asistente IA en `ninguno`) en las 3 operaciones | 403 `SIN_PERMISO` y sin fila en `consumos_ia` |
| Abogado en `GET /ia/consumo` (sin Administración) | 403 `SIN_PERMISO` |
| Falta la consulta, consulta en blanco, consulta de más de 4 000 caracteres, rol `sistema` en el historial, falta el contenido, faltan las instrucciones | 400 `VALIDACION` con el campo (`historial.0.rol` en el caso del rol) |
| `tenantId` en el cuerpo | 400: la empresa sale solo del token |
| Consultar | 200 con `respuesta`, `advertenciaLegal` del servidor y `tokensUsados` |
| Analizar documento | 200 con resumen, partes, fechas, riesgos y recomendaciones |
| Redactar | 200 con borrador y notas de revisión |
| Registro de cada operación | Fila en `consumos_ia` (empresa, persona, operación, proveedor, modelo, tokens) y evento `ia.<operacion>` en la bitácora; ni la fila ni el evento contienen el texto enviado |
| `GET /audit?accion=ia` | Muestra los eventos de IA |
| `GET /ia/consumo` | Totales del mes de la empresa del token y las 3 operaciones |
| Empresa B | No ve el consumo de A; lo de B no se suma a A |
| RLS con el contexto de B por `PrismaService` | 0 filas de A; agregar una fila de A es rechazado por la política |
| UPDATE y DELETE en `consumos_ia` | `permission denied` aun para la propia empresa |
| Proveedor que tarda más que el máximo | 503 `IA_NO_DISPONIBLE`, sin consumo |
| Proveedor responde 429 con `retry-after: 30` | 503 `IA_CUOTA_AGOTADA` con `Retry-After: 30`, sin consumo |
| Proveedor responde 503 (saturado) | 503 `IA_NO_DISPONIBLE` con `Retry-After: 10`, sin consumo |
| Proveedor responde 500 | 502 `IA_ERROR_PROVEEDOR`, sin consumo |
| Los 4 casos de falla con Gemini nativo | Mismo resultado que con el compatible con OpenAI |
| RAG: A pregunta por una palabra que solo está en el grafo de B | `rag_interno`, sin fuentes, `sugerirBusquedaActualizada: true` y nada de B en la respuesta; B, con la misma pregunta, recibe su nodo como fuente |
| RAG sin tildes | "apelacion" encuentra el nodo "COGEP art. 256 apelación" |
| `buscarActualizado: true` | `busqueda_actualizada` con la fuente web del simulado; el evento `ia.consultar` guarda el modo y no la consulta |
| `buscarActualizado` que no es booleano | 400 `VALIDACION` |
| 11 consultas seguidas de la misma persona | Las 10 primeras 200; la 11.ª 429 `DEMASIADOS_INTENTOS` con `Retry-After` |

## Voz del asistente (TTS)

Actualizado: 2026-12-29 · Rama: `feat/ia-tts-gemini`

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/ia/voz.spec.ts` | 41 | ✅ |
| E2E (PostgreSQL real) | `test/voz.e2e-spec.ts` | 27 | ✅ |

Ninguna llama a Gemini de verdad: el proveedor de voz es el simulado
(`IA_MOCK=true`) o `ProveedorVozGemini` contra `fetch` falso o un servidor HTTP
local. Cuelga de `@pruebas-voz.leggal.test` y `@pruebas-voz-sin-clave.leggal.test`.

### Unitarias

| Qué se prueba | Esperado |
|---|---|
| Preferencias guardadas | Las del perfil si valen; sin perfil, en null, voz retirada o velocidad fuera de rango → `Kore` y `1` |
| WAV | Cabecera RIFF/WAVE de 44 bytes, PCM 16 bits mono, frecuencia del `mimeType` (o 24 kHz), duración correcta |
| Validación de `POST /ia/tts` | Texto vacío, de más de 2 000, voz fuera de la lista o en minúsculas, velocidad < 0.5, > 2 o en texto, campo desconocido → error en el campo; 2 000 exactos pasan; velocidad a dos decimales |
| Validación de `PATCH /users/me/voice` | Uno o los dos campos; `null` restablece; cuerpo vacío o valores inválidos se rechazan |
| Proveedor Gemini (`fetch` falso) | Cuerpo con `responseModalities: ['AUDIO']` y `voiceName`; URL del modelo de voz sin la clave (va en `x-goog-api-key`); 429 → cuota, 503 → saturado, 403 → externo, sin audio, audio impar o no JSON → externo, tiempo agotado → tiempo; la clave nunca en el error |
| `crearProveedorVoz` | `IA_MOCK` → simulado; sin clave → null; clave con Groq → null; clave de Gemini → Gemini con `IA_MODELO_VOZ` |
| `IaService.sintetizarVoz` | Voz y velocidad del perfil, por defecto o del cuerpo (manda el cuerpo); WAV válido; consumo `sintetizar_voz` y bitácora sin el texto; sin proveedor → 503 `IA_VOZ_NO_DISPONIBLE` sin cupo ni consumo; fallas de Gemini → 503/502 sin consumo; límite → 429 sin llamar a Gemini |

### E2E

| Caso | Esperado |
|---|---|
| `GET`/`PATCH /users/me/voice` sin token | 401 |
| `GET` sin nada guardado | `Kore`, `1` y las opciones (30 voces, rango 0.5–2) |
| `PATCH` (también sin empresa elegida) | Guarda; un campo solo no borra el otro; `null` restablece; la fila de `perfiles` queda igual |
| `PATCH` con voz inválida, velocidad 0.4, 2.5 o en texto, vacío o con campos de más | 400 `VALIDACION` en el campo |
| `POST /ia/tts` sin token, sin empresa, contador | 401, 403 `EMPRESA_NO_ELEGIDA`, 403 `SIN_PERMISO` sin consumo |
| Sin texto, en blanco, de más, voz o velocidad inválidas, `tenantId` | 400 `VALIDACION` en el campo, sin consumo |
| Sin voz ni velocidad | `audio/wav` válido con `X-Voz` y `X-Velocidad-Voz` del perfil, `no-store`, duración y tokens |
| Voz y velocidad en el cuerpo | Mandan sobre el perfil |
| Consumo | Fila `sintetizar_voz` en la empresa del token y evento sin el texto; sale en `/ia/consumo` de A y no en el de B |
| 11 lecturas seguidas | La 11.ª 429 `DEMASIADOS_INTENTOS` con `Retry-After` |
| Gemini (servidor falso) con audio | Lo pide con `AUDIO` y la voz, con la clave en la cabecera; WAV de 44 + PCM bytes, 100 ms, 10 tokens |
| Gemini 429, 503, 500 o sin audio | 503 `IA_CUOTA_AGOTADA` (`Retry-After: 30`), 503 `IA_NO_DISPONIBLE` (10), 502 `IA_ERROR_PROVEEDOR`; sin consumo ni la clave en la respuesta |
| App sin `IA_API_KEY` ni `IA_MOCK` | Arranca; `POST /ia/tts` 503 `IA_VOZ_NO_DISPONIBLE` sin consumo; `PATCH /users/me/voice` sigue funcionando |

También se ajustaron `/ia/consumo` (ahora trae `sintetizar_voz`) en
`test/ia.e2e-spec.ts` y las cabeceras CORS expuestas en
`test/seguridad-http.e2e-spec.ts`.

## Prueba de humo con Gemini real

No corre en `npm run test:e2e` (patrón `humo-spec`). Usa la `IA_API_KEY` del
`.env` sin mostrarla y gasta cuota real:

```bash
cd backend
npm run test:ia-real
# Si el .env tiene un modelo que responde 404 (gemini-2.5-flash):
IA_MODELO=gemini-3.5-flash npm run test:ia-real
```

Resultado del 2026-12-12 con `gemini-3.5-flash`:

| Caso | Resultado |
|---|---|
| Consulta corta sobre plazos en Ecuador | 200; fila en `consumos_ia` con `proveedor=gemini`, `modelo=gemini-3.5-flash`, 160 tokens de entrada, 52 de salida, ~3 s |
| Análisis de un contrato de arrendamiento corto | 200; 2 partes, 2 fechas, 3 riesgos; 767 tokens |

Observaciones:

- `gemini-2.5-flash` y `gemini-2.5-flash-lite` aparecen en la lista de modelos
  pero responden 404 al chat con la clave del proyecto. Por eso el valor por
  defecto es `gemini-3.5-flash`.
- En la consulta, el modelo citó un plazo del COGEP que hay que verificar: se
  confirma que la `advertenciaLegal` es necesaria.
