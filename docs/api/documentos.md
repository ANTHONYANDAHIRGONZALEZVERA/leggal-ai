# Documentos (`/documents`)

Biblioteca de documentos de la empresa: subida con URL firmada, registro,
lista, detalle, análisis con IA y revisión de un abogado. Código:
`backend/src/documentos/`. Pruebas:
[docs/pruebas/backend/documentos.md](../pruebas/backend/documentos.md).

Reemplaza la parte de Documentos de
[docs-agenda-asistente-borrador-frontend.md](docs-agenda-asistente-borrador-frontend.md)
(que proponía 20 MB). Lo que cambia respecto del borrador está en
[Diferencias con el borrador](#diferencias-con-el-borrador).

Todas las rutas, salvo el `PUT` de subida, son de la empresa del token
(`tid`), pasan por el guard de [permisos.md](permisos.md) y por RLS
([rls.md](rls.md)). Un id de otra empresa responde `404 NO_ENCONTRADO`, igual
que uno que no existe.

## Tope de 10 MB

`MAX_BYTES_DOCUMENTO_IA = 10 * 1024 * 1024` (10 485 760 bytes) en
`src/documentos/limites.ts`. Exactamente 10 MB **sí** se acepta; un byte más,
no. Se revisa en cada paso:

| Paso | Qué se mide |
|---|---|
| `POST /documents/upload-url` | El tamaño declarado (`tamano`) |
| `PUT /documents/upload/:token` | Los bytes que llegan: no más que los declarados ni que 10 MB |
| `POST /documents` | El tamaño real del archivo guardado |
| `POST /documents/:id/analyze` | El tamaño real del archivo guardado, **antes** de leerlo y de llamar a la IA (no gasta cuota) |

La tabla tiene además `CHECK (tamano > 0 AND tamano <= 10485760)`.

Pasarse responde **413**, como la foto de perfil (`MAXIMO_BYTES_FOTO`):

```json
{
  "codigo": "ARCHIVO_MUY_GRANDE",
  "mensaje": "El archivo supera el límite de 10 MB para análisis con IA.",
  "campos": { "tamano": "Máximo 10 MB" }
}
```

## Tipos

```ts
TipoArchivo = 'pdf' | 'docx' | 'imagen'      // imagen: JPG o PNG
EstadoDocumento = 'sin_analizar' | 'pendiente' | 'analizado'
//  sin_analizar: subido, la IA aún no lo leyó
//  pendiente: la IA extrajo datos y falta que un abogado los revise
//  analizado: un abogado aprobó (o corrigió) lo extraído
PersonaRef = { id, nombre } | null            // null si la cuenta ya no existe
DocumentoResumen = {
  id, nombre, tipo, tamano /* bytes reales */, paginas: number | null,
  casoId: string | null, estado, subidoPor: PersonaRef, subidoEn /* ISO */
}
Documento = DocumentoResumen & {
  resumen: string | null,
  datos: { clave, titulo, valor }[],          // partes y fechas clave, editables
  riesgos: { descripcion, nivel: 'bajo' | 'medio' | 'alto' }[],
  recomendaciones: string[],
  advertenciaLegal: string | null,            // solo si ya se analizó
  analizadoEn: string | null,
  revisadoPor: PersonaRef, revisadoEn: string | null
}
```

`paginas` solo se conoce en PDF (al analizar). En DOCX queda `null`: Word no
fija las páginas.

## Rutas

| Ruta | Permiso | Respuesta |
|---|---|---|
| `GET /documents?casoId=&estado=` | Documentos `ver` | `{ documentos: DocumentoResumen[] }`, lo más nuevo primero, hasta 100 |
| `GET /documents/:id` | Documentos `ver` | `{ documento: Documento }` |
| `POST /documents/upload-url` | Documentos `editar` | `{ clave, url, cabeceras, venceEn, tamanoMaximo }` |
| `PUT /documents/upload/:token` | La firma de la URL (sin token de sesión) | **204** |
| `POST /documents` | Documentos `editar` | **201** `{ documento: Documento }` |
| `POST /documents/:id/analyze` | Documentos `editar` **y** Asistente IA `editar` | `{ documento: Documento }` en `pendiente` |
| `PATCH /documents/:id/review` | Aprobar respuestas IA `editar` **y** Documentos `editar` | `{ documento: Documento }` en `analizado` |

En los roles base: suben y analizan Administrador, Abogado/a y Asistente
legal; revisan solo Administrador y Abogado/a; Contador y Solo lectura ven.

## Subir un archivo (3 pasos)

### 1. `POST /documents/upload-url`

```json
{ "nombre": "Contrato.pdf", "tipo": "pdf", "tamano": 245760 }
```

- `tipo` `imagen` toma la extensión del nombre: `.jpg`, `.jpeg` o `.png`. Otra
  → `400` en `nombre`.
- Más de 10 MB → `413 ARCHIVO_MUY_GRANDE`.

**200**

```json
{
  "clave": "documentos/<empresa>/<uuid>.pdf",
  "url": "https://api.leggalia.lat/documents/upload/<token>",
  "cabeceras": { "Content-Type": "application/pdf" },
  "venceEn": "2026-12-27T21:10:00.000Z",
  "tamanoMaximo": 245760
}
```

La URL dura **10 minutos**, sirve **una sola vez** y solo para esa clave y
esos bytes. La clave la arma el servidor; el nombre del archivo nunca llega
al disco.

### 2. `PUT url`

El archivo **tal cual** en el cuerpo (no multipart), con las `cabeceras`. No
lleva token de sesión: lo autoriza la firma HMAC de la URL (derivada de
`JWT_SECRETO`), como una URL prefirmada de R2/S3. Con R2, la app subirá
directo al bucket y esta ruta dejará de usarse, sin cambiar los pasos.

| Estado | `codigo` | Cuándo |
|---|---|---|
| 204 | — | Guardado |
| 400 | `VALIDACION` (`campos.archivo`) | Vacío, enviado como JSON o formulario, o la firma del archivo no es la del tipo declarado (un DOCX con URL de PDF, un ejecutable renombrado) |
| 403 | `URL_SUBIDA_INVALIDA` | Vencida, alterada o ya usada |
| 413 | `ARCHIVO_MUY_GRANDE` | Más bytes que los declarados o más de 10 MB. Se corta al primer byte de más |

### 3. `POST /documents`

```json
{ "nombre": "Contrato.pdf", "tipo": "pdf", "tamano": 245760, "clave": "documentos/…", "casoId": null }
```

Queda `sin_analizar`. `tamano` se guarda con los bytes **reales** del archivo,
no con los declarados.

| Estado | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` (`campos.clave`) | Clave que el servidor no emitió para esta empresa, archivo sin subir, o ya registrado |
| 400 | `VALIDACION` (`campos.tipo`) | El tipo no coincide con el archivo subido |
| 413 | `ARCHIVO_MUY_GRANDE` | El archivo guardado pasa de 10 MB |

`casoId` se guarda sin llave foránea: el módulo de casos todavía no existe.

## POST /documents/:id/analyze

Lee el archivo guardado, saca el texto y lo manda a la IA con **las mismas
reglas que `/ia/analizar-documento`** ([ia.md](ia.md)): límite por minuto de la
persona y de la empresa, fila en `consumos_ia`, evento `ia.analizar_documento`
y errores `429/502/503`. Queda `pendiente`.

| Tipo | Cómo se lee |
|---|---|
| PDF con texto | `unpdf` (PDF.js sin `eval`); cuenta las páginas |
| DOCX | `mammoth` (texto de los párrafos) |
| Imagen o PDF escaneado | Todavía no: **OCR en una PR aparte** |

- A la IA van como máximo los primeros 50 000 caracteres (lo mismo que
  acepta `/ia/analizar-documento`); la bitácora dice si se recortó.
- El texto **nunca** se guarda ni va a la bitácora ni al log.
- `datos` sale de las partes (`parte_1`, título = rol, valor = nombre) y de
  las fechas clave (`fecha_1`, título = descripción, valor = fecha).

| Estado | `codigo` | Cuándo |
|---|---|---|
| 403 | `SIN_PERMISO` | Sin Documentos o sin Asistente IA en `editar` |
| 409 | `YA_ANALIZADO` | No estaba `sin_analizar` (también si dos análisis corren a la vez) |
| 413 | `ARCHIVO_MUY_GRANDE` | El archivo guardado pasa de 10 MB. No llama a la IA |
| 422 | `TIPO_NO_ANALIZABLE` | Es una imagen (OCR pendiente). No llama a la IA |
| 422 | `ARCHIVO_ILEGIBLE` | Con contraseña, dañado, vacío, sin texto (escaneado) o el archivo ya no está |
| 429 / 502 / 503 | Los de [ia.md](ia.md) | Límite por minuto o fallas del proveedor. El documento sigue `sin_analizar` |

## PATCH /documents/:id/review

```json
{ "datos": [{ "clave": "parte_1", "valor": "María Pérez Ruiz" }], "casoId": "…" }
```

- Solo claves que ya están en el documento; las que no se mandan quedan
  igual. Ningún valor puede quedar vacío.
- `casoId` sin mandar no cambia; `null` desvincula.
- Deja `analizado`, con `revisadoPor` y `revisadoEn`. Se puede volver a
  revisar un documento `analizado`.
- Es la regla 1 de [permisos.md](permisos.md): lo que dice la IA no se usa sin
  que lo apruebe un abogado.

| Estado | `codigo` | Cuándo |
|---|---|---|
| 400 | `VALIDACION` | Valor vacío o de más de 2000, o clave que no está en el documento |
| 403 | `SIN_PERMISO` | Sin Aprobar respuestas IA o sin Documentos en `editar` |
| 409 | `SIN_ANALIZAR` | La IA todavía no lo analizó |

## Bitácora

| Acción | Detalle (sin nombres ni texto del documento) |
|---|---|
| `documento.registrar` | `tipo`, `tamano`, `casoId` |
| `documento.analizar` | `tipo`, `tamano`, `paginas`, `caracteres`, `recortado`, `tokensUsados` |
| `documento.revisar` | `estadoAnterior`, `corregidos`, `casoId` |

Además, el análisis deja `ia.analizar_documento` con su consumo.

## Diferencias con el borrador

- **10 MB**, no 20 MB, y `413 ARCHIVO_MUY_GRANDE` (no `400` con `campos.archivo`).
- Las respuestas van envueltas: `{ documento }` y `{ documentos }`, como el
  resto de la API.
- `casoId` en vez de `caso: CasoRef`: el módulo de casos todavía no existe.
- `upload-url` devuelve también `venceEn` y `tamanoMaximo`.
- `Documento` suma `riesgos`, `recomendaciones`, `advertenciaLegal` y
  `analizadoEn`.
- `ARCHIVO_ILEGIBLE` es `422`, como proponía el borrador; las fotos responden
  `422 TIPO_NO_ANALIZABLE` hasta que llegue el OCR.

## Pendiente

- OCR de fotos y PDF escaneados.
- R2/S3: la app subirá directo al bucket con su URL prefirmada.
- Borrar archivos subidos que nunca se registraron (tarea programada).
- Paginación de la lista (hoy, los 100 más nuevos).
- `caso: CasoRef` cuando exista el módulo de casos, y la trazabilidad del caso.
- Borrar un documento.
