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
tablas con RLS activado y forzado.
