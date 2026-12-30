# Pruebas: grafo de conocimiento jurídico

> Contrato que se prueba: [`docs/api/grafos.md`](../../api/grafos.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-13 · Rama: `feat/grafos-backend` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/grafos/grafos.spec.ts` | 28 | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/grafos.e2e-spec.ts` | 45 | ✅ |

Las e2e usan dos empresas (A y B), un Abogado/a y un Solo lectura de A, y
cuelgan de `@pruebas-grafos.leggal.test`; todo se borra al terminar. El
análisis de IA de la prueba encadenada usa el proveedor simulado.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Etiquetas | Espacios repetidos a uno; la clave ignora tildes, mayúsculas y espacios; tope de 200; recorte en un espacio con "…" |
| Parte → tipo | S.A., Cía. Ltda., SAS, Banco, GAD, Cooperativa → `empresa`; nombres de personas (también "Andrea Salas") → `persona` |
| Nivel de riesgo | bajo/alto con cualquier escritura; lo demás, medio; pesos 1/2/3 |
| Filtro de la red | Defectos (profundidad 2, límite 100); `tipos` con espacios y comas de más; rechaza profundidad 0, 4 o decimal, límite > 500, tipo desconocido, lista vacía, id inválido y `tenantId` |
| Nodo | Estricto; metadatos planos y hasta 20 datos |
| Arista | Peso 1 por defecto; sin bucles (error en `destinoId`); peso negativo rechazado |
| Análisis | Acepta la respuesta de la IA tal cual e ignora `recomendaciones`, `advertenciaLegal` y `tokensUsados`; listas vacías por defecto; tope de 50 partes; `tenantId` rechazado |
| Respuestas | Fechas ISO; nunca salen `tenantId` ni la etiqueta normalizada |

## E2E

| Caso | Esperado |
|---|---|
| Sin token en las 5 rutas | 401 |
| Token sin empresa | 403 `EMPRESA_NO_ELEGIDA` |
| Solo lectura | `GET /grafos/red` 200; crear nodo o arista, borrar y generar → 403 `SIN_PERMISO`, sin crear ni borrar nada |
| Cuerpos inválidos: `tenantId`, tipo o relación desconocidos, etiqueta en blanco o de más de 200, metadatos anidados, arista consigo mismo, análisis sin resumen | 400 `VALIDACION` con el campo |
| Query inválida: profundidad 0, 4 o texto, tipo desconocido, `tipos=,`, límite 501, id inválido, `tenantId` | 400 `VALIDACION` con el campo |
| DELETE con un id que no es uuid | 404 `NO_ENCONTRADO` |
| Crear nodo | 201 con sus datos; el mismo con otra escritura (`  maria   PÉREZ `) → 200, mismo nodo; otro tipo → otro nodo; un solo evento `grafo.crear_nodo` sin la etiqueta |
| Misma etiqueta en la empresa B | Es otro nodo |
| Crear arista | 201; la misma otra vez → 200 con la misma arista y una sola fila; otra relación entre los mismos nodos → otra arista; un solo evento |
| Arista con un nodo inexistente o de la empresa B (en los dos sentidos, y desde B hacia A) | 404 `NO_ENCONTRADO`, sin crear nada |
| Recorrido desde n0 en la cadena n0–n1–n2–n3–n4 (+ riesgo en n1, aristas en los dos sentidos) | Profundidad 1, 2 y 3 devuelven exactamente hasta ese salto, con su `nivel` mínimo; nunca n4 ni el nodo aislado; solo aristas entre nodos devueltos; totales correctos |
| Profundidad por defecto | 2 |
| `tipos` | Solo avanza por esos tipos (el central siempre va) |
| `limite=2` | Los dos más cercanos y `truncado: true` |
| Sin nodo central | El más conectado primero, `nivel` null, solo los tipos pedidos |
| Nodo central inexistente o de otra empresa | 404 |
| Red de B | No trae ningún nodo de A |
| Borrar | 200 con `aristasEliminadas`; sus aristas desaparecen y las demás siguen; evento `grafo.eliminar_nodo`; borrarlo otra vez → 404 |
| B borra un nodo de A | 404 y el nodo sigue |
| Generar desde un análisis (partes como objeto y como texto, riesgo con nivel desconocido) | Documento con resumen y `referenciaId`; S.A. → empresa, personas → persona; fecha → `clausula`; aristas FIRMA, TIENE_RIESGO (pesos 3 y 2) y VENCE_EN; 7 nodos y 6 aristas creados |
| Repetir el análisis (título con otra escritura) | 0 nodos y 0 aristas creados, mismos ids |
| Análisis de otro documento con una parte ya existente | Reutiliza ese nodo |
| Bitácora del análisis | Cifras e ids; ni la cédula, ni la empresa, ni el riesgo, ni el título; `GET /audit?accion=grafo` muestra los cuatro tipos de evento |
| Encadenado con `POST /ia/analizar-documento` | Su respuesta entra tal cual y crea 1 + partes + riesgos + fechas nodos |
| Red desde el documento generado | Exactamente sus nodos y sus 6 aristas |
| RLS con el contexto de B por `PrismaService` | 0 nodos y 0 aristas de A; actualizar y borrar los de A afecta 0 filas; agregar un nodo de A es rechazado por la política |
| RLS sin contexto | 0 nodos y 0 aristas |
| Llaves compuestas (sin RLS, superusuario) | Una arista de A hacia un nodo de B se rechaza por llave foránea |

También se actualizó `test/rls-aislamiento.e2e-spec.ts`: ahora son ocho las
tablas con RLS activado y forzado (nueve desde `clientes`).

### Por cliente (`describe('por cliente…')` en `test/grafos.e2e-spec.ts`)

| Caso | Esperado |
|---|---|
| `clienteId` de otra empresa o inexistente en `POST /grafos/nodos`, `generar-desde-analisis` y `GET /grafos/red` | 400 `VALIDACION` en `campos.clienteId`; no se crea ningún nodo |
| La misma etiqueta en el cliente Uno, el Dos y sin cliente | Tres nodos distintos con su `clienteId`; repetirla en Uno (otra escritura) devuelve el mismo (200); autor guardado y `clienteId` en la bitácora |
| Arista entre nodos de clientes distintos | 400 `VALIDACION` en `campos.destinoId`; no se crea |
| Arista entre un nodo de cliente y uno de la empresa | 201 |
| Vista local `?clienteId=Uno` | Solo nodos de Uno: ni el compartido ni los de Dos |
| Vista local desde un nodo central de Uno | Solo Uno y su parte (no sale al nodo compartido); 1 arista |
| Red de la empresa desde el mismo nodo (sin `clienteId`) | Incluye el nodo compartido |
| Vista local de Uno con un nodo central de Dos | 404 `NO_ENCONTRADO` |
| `generar-desde-analisis` con Uno y con Dos | Cada subgrafo (4 nodos) a nombre de su cliente, sin ids en común; `clienteId` en la bitácora |
| RAG `buscar` desde la empresa A | Encuentra los nodos de Uno, de Dos y de la empresa; nunca el de B (con la misma palabra) |
| RAG pidiendo el tenant de B con el contexto de A | 0 resultados (RLS) |
| Llave compuesta (superusuario, sin RLS) | Un nodo de A con un cliente de B se rechaza por llave foránea |

Unitarias (`src/grafos/grafos.spec.ts`): `clienteId` opcional en el filtro, el
nodo y el análisis (uuid; uno mal formado se rechaza) y `nodoRespuesta` lo devuelve.

### Normativa base (`test/normativa-base.e2e-spec.ts`)

Empresas A, B y C de `@pruebas-normativa.leggal.test`; B tiene un cliente.
El seed se llama con el mismo cliente del script (rol `leggal_api`, con RLS).

| Caso | Esperado |
|---|---|
| Sembrar A dos veces | La primera crea los 29 nodos y las 36 aristas; la segunda, 0 creados, 0 actualizados, 29 sin cambios y 0 aristas. Mismos nodos y mismo `actualizado_en` |
| Nodos sembrados | Todos `norma`, `clienteId` y `creadoPorId` en null, `metadatos.origen = "normativa_base"`, con descripción y con texto de búsqueda |
| Se cambia el texto de una norma sembrada | La siguiente corrida la actualiza (1 actualizada) y deja el texto del archivo |
| C ya tenía una norma con la misma etiqueta | Se respeta: su texto y su autor no cambian; se crean las otras 28 |
| `tenant_id` pedido | El de A se acepta; uno que no es uuid o que no existe da error claro |
| Cliente del seed sin `app.tenant_id` | No ve ningún nodo (RLS) |
| `POST /tasks/rag/sincronizar` con `alcance: "empresa"` (admin de A) | 29 nodos `norma`, 29 con descripción, 0 reindexados |
| Mismo endpoint con alcance `propio` (abogado de A) | 0 nodos: la normativa no es de nadie |
| `POST /ia/consultar` de A: plazo para apelar, causales de visto bueno, despido intempestivo, derechos ARCO y consentimiento, debido proceso | Cada pregunta trae entre sus fuentes la norma esperada |
| B pregunta lo mismo | `fuentes: []`; su red y la vista local de su cliente vacías; su sincronización cuenta 0 nodos |

Unitarias (`src/grafos/normativa-base/normativa-base.spec.ts`, 15 casos): los
4 cuerpos con su nodo y al menos 4 artículos; etiquetas únicas ya
normalizadas y de hasta 200; descripciones de 200 a 1 500 caracteres;
aristas entre nodos del conjunto, sin repetir y hasta 5 por artículo; las
palabras clave de cada tema están en el texto indexado; `--tenant`,
`--tenant=` y `SEED_TENANT_ID` (el argumento manda; vacío = todas).
