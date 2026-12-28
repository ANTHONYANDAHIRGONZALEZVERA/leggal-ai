# Pruebas: documentos

> Contrato que se prueba: [`docs/api/documentos.md`](../../api/documentos.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-27 · Rama: `feat/documentos-backend` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/documentos/documentos.spec.ts` | 15 | ✅ |
| Unitarias | `src/documentos/extraer-texto.spec.ts` | 5 | ✅ |
| Unitarias | `src/almacenamiento/almacenamiento.spec.ts` (medir y no pisar) | 2 nuevos | ✅ |
| E2E (PostgreSQL y Redis reales) | `test/documentos.e2e-spec.ts` | 18 | ✅ |
| E2E | `test/rls-aislamiento.e2e-spec.ts` (`documentos` con RLS forzado) | 1 cambiado | ✅ |

Archivos en memoria (`ALMACENAMIENTO_TRANSPORTE=memoria`) e IA simulada
(`IA_MOCK=true`). Los archivos de ejemplo están en `backend/test/archivos/`:
`contrato.pdf` (2 páginas con texto), `sin-texto.pdf` y `demanda.docx`. Las
e2e cuelgan de `@pruebas-documentos.leggal.test`; todo se borra al terminar.

## Tope de 10 MB

| Caso | Esperado |
|---|---|
| Constante | `MAX_BYTES_DOCUMENTO_IA` = 10 485 760 (unitaria) |
| Exactamente 10 MB | Pasa en `exigirTamano` (unitaria) y en la URL, la subida y el registro (e2e); en `analyze` pasa el chequeo de tamaño y responde `422 ARCHIVO_ILEGIBLE` porque no tiene texto (no `413`) |
| 10 MB + 1 byte | `413 ARCHIVO_MUY_GRANDE` con `mensaje` y `campos.tamano: "Máximo 10 MB"` (unitaria y e2e al pedir la URL; cuerpo exacto del contrato) |
| Subir un byte más que lo declarado | `413` y no se guarda nada (e2e); `leerCuerpo` corta al byte de más (unitaria) |
| `analyze` con el archivo guardado de 10 MB + 1 (registrado con otro tamaño) | `413` con el cuerpo del contrato, **sin llamar a la IA**, sin fila nueva en `consumos_ia`, y el documento sigue `sin_analizar` |

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Extensión por tipo | `pdf` y `docx` por el tipo; `imagen` por el nombre (`.jpg`, `.jpeg`, `.png`); otra → null |
| Firma del archivo | `%PDF-`, ZIP para DOCX, JPEG y PNG; un ejecutable o un tipo cruzado no pasa |
| Claves | `documentos/<empresa>/<uuid>.<ext>`; el almacenamiento las acepta; nada con `../`; `empresaDeClave` |
| URL firmada | Vale hasta vencer; alterada (más bytes u otra clave), con otra llave o mal formada → null; la llave no es `JWT_SECRETO` |
| Esquemas | El tope no es `400` (lo decide el servicio con `413`); tamaño 0, decimal, tipo desconocido o campos de más → inválido; `casoId` por defecto `null`; en la revisión, valor vacío inválido y `casoId` sin mandar queda sin cambiar |
| Datos desde el análisis | Partes y fechas como `{ clave, titulo, valor }`, sin valores vacíos |
| Texto de un PDF | El texto de las 2 páginas y `paginas: 2` |
| PDF sin texto o dañado | `422 ARCHIVO_ILEGIBLE` (el de sin texto menciona el escaneo) |
| Texto de un DOCX | Los párrafos, `paginas: null`; un ZIP que no es Word → `422` |
| Almacenamiento local y en memoria | `medir` da los bytes sin leer el archivo, `null` si no existe; guardar otra vez la misma clave → `EEXIST` |

## E2E

| Caso | Esperado |
|---|---|
| URL de subida | Absoluta, a `/documents/upload/<token>`; clave de la empresa; `Content-Type` del tipo; vence en 10 minutos |
| URL alterada / usada dos veces | `403 URL_SUBIDA_INVALIDA` |
| DOCX con URL de PDF | `400` con `campos.archivo: "El archivo no es un PDF"`; vacío → `400`; enviado como JSON → `400` |
| Imagen `.gif` / tipo desconocido | `400` en `nombre` / `400` |
| Registrar | `201` con el tamaño real, `sin_analizar`, `subidoPor`, sin la clave en la respuesta; evento `documento.registrar` sin el nombre |
| Clave de otra empresa, sin subir, ya registrada o tipo distinto | `400` (`campos.clave` o `campos.tipo`) |
| Lista | Lo más nuevo primero; filtros `casoId` y `estado`; nada de otra empresa; `casoId` inválido → `400` |
| Permisos | Sin token `401`; el contador lee pero no pide URL (`403 SIN_PERMISO`) |
| Analizar un PDF | `pendiente`, `paginas: 2`, resumen, datos, riesgos, recomendaciones y advertencia; una fila más en `consumos_ia`; `documento.analizar` sin el texto; otra vez → `409 YA_ANALIZADO` |
| Analizar un DOCX | `pendiente`, `paginas: null` |
| Analizar una foto | `422 TIPO_NO_ANALIZABLE` sin llamar a la IA |
| Analizar sin Asistente IA en `editar` | `403 SIN_PERMISO` (rol con ese módulo en `ninguno`) |
| Revisar | `409 SIN_ANALIZAR` antes de analizar; la asistente legal (sin Aprobar respuestas IA) → `403`; clave inventada o valor vacío → `400`; la abogada corrige un valor y vincula un caso → `analizado`, `revisadoPor`, evento `documento.revisar` con `corregidos: 1` |
| Aislamiento | Otra empresa: ver, analizar o revisar un documento ajeno → `404 NO_ENCONTRADO` y no cambia nada; id que no es uuid → `404` |
| RLS | `documentos` aparece entre las tablas con RLS activado y forzado |

## Resultado de la corrida completa

- Unitarias: 450/450 (34 suites).
- E2E: 379/379 (20 suites), con PostgreSQL y Redis de Docker.
- `prisma migrate diff` entre la base migrada y `schema.prisma`: sin diferencias.
- Tipos, lint y build sin errores.
