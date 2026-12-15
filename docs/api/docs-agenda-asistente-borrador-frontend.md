# Docs, Agenda, Búsqueda y Asistente: borrador del frontend

> **Propuesta, no contrato.** La escribió el frontend para las pantallas de
> Docs (biblioteca, detalle y análisis), Agenda (semana, detalle, nueva y
> editar), Búsqueda y Chat IA (chat e historial). Ya la usa la API simulada
> (`frontend/src/services/api/mock-documentos-agenda.ts` y `mock-asistente.ts`).
> Cuando Joel escriba el contrato, manda el contrato: se ajusta la app y se
> borra este archivo.

Todas las rutas son de la empresa del token (`tid`) y pasan por el guard de
[`permisos.md`](permisos.md). Para leer se pide **ver** y para crear o cambiar
se pide **editar**. Los errores son los de siempre: `403 EMPRESA_NO_ELEGIDA`,
`SIN_ACCESO_EMPRESA` o `SIN_PERMISO`, y `404 NO_ENCONTRADO` si el id no es de
esa empresa. `400 VALIDACION` trae `campos` con el mensaje de cada campo.

Tipos compartidos: `PersonaRef = { id, nombre }` y
`CasoRef = { id, numero: "0142", titulo }`.

## Documentos (módulo `documentos`)

### Tipos
```ts
TipoArchivo = 'pdf' | 'docx' | 'imagen'
EstadoDocumento = 'sin_analizar' | 'pendiente' | 'analizado'
//  sin_analizar: subido, la IA aún no lo leyó
//  pendiente: la IA extrajo datos y falta que un abogado los revise
//  analizado: un abogado aprobó (o corrigió) lo extraído
DocumentoResumen = {
  id, nombre, tipo, tamano /* bytes */, paginas: number | null,
  caso: CasoRef | null, estado, subidoPor: PersonaRef, subidoEn /* ISO */
}
Documento = DocumentoResumen & {
  resumen: string | null,
  datos: { clave, titulo, valor }[],   // partes, pretensión, fechas, cuantía…
  revisadoPor: PersonaRef | null, revisadoEn: string | null
}
```

### Rutas
| Ruta | Permiso | Respuesta |
|---|---|---|
| `GET /documents?casoId=` | ver | `{ documentos: DocumentoResumen[] }`, lo más nuevo primero. Sin `casoId` trae todos |
| `GET /documents/:id` | ver | `Documento` |
| `POST /documents/upload-url` | editar | `{ clave, url, cabeceras }` |
| `POST /documents` | editar | **201** `Documento` |
| `POST /documents/:id/analyze` | editar | `Documento` en `pendiente` con `resumen` y `datos`. **409 `YA_ANALIZADO`** si no estaba `sin_analizar` |
| `PATCH /documents/:id/review` | editar **y** `aprobar_ia` editar | `Documento` en `analizado`. **409 `SIN_ANALIZAR`** |

### Subir un archivo (3 pasos)
El archivo no pasa por el servidor de la API. Va directo al almacenamiento
(R2 o S3) con una URL firmada:

1. `POST /documents/upload-url` con `{ nombre, tipo, tamano }`. El servidor
   revisa el tipo (PDF, DOCX, JPG o PNG) y que pese hasta **20 MB**. Si algo
   falla, responde `400 VALIDACION` con `campos.archivo`. Si está bien, responde
   `{ clave, url, cabeceras }`. La URL dura poco y solo sirve para esa clave.
2. La app hace `PUT url` con el archivo y esas `cabeceras`.
3. `POST /documents` con `{ nombre, tipo, tamano, clave, casoId }`. Si la
   clave no la emitió el servidor o el archivo no está, responde `400`
   (`campos.archivo`). Si `casoId` no existe, responde `400` (`campos.casoId`).
   Si todo está bien, queda `sin_analizar` y, si tiene caso, suma un evento
   `documento` a su trazabilidad.

La app también revisa el tipo y el tamaño antes de subir, para no gastar
datos. Aun así, el servidor siempre lo vuelve a revisar.

### Revisar lo extraído
`PATCH /documents/:id/review` con `{ datos: { clave, valor }[], casoId }`:
- Guarda los valores corregidos (ningún valor puede quedar vacío) y los
  vincula al caso.
- Deja el documento `analizado`, con `revisadoPor` y `revisadoEn`.
- Suma un evento a la trazabilidad del caso.
- Sin el permiso `aprobar_ia` responde 403. Es la regla 1 de permisos: lo
  que dice la IA no se usa sin que lo apruebe un abogado.

## Agenda (módulo `actividades`)

### Tipos
```ts
TipoActividad = 'audiencia' | 'plazo' | 'tarea' | 'reunion'
Recordatorio = '1d' | '3d' | '1s'          // 1 día, 3 días o 1 semana antes
ActividadResumen = {
  id, tipo, titulo, fecha /* ISO con hora */, lugar: string | null,
  caso: CasoRef | null, responsable: PersonaRef, completada: boolean
}
Actividad = ActividadResumen & {
  notas: string | null, recordatorios: Recordatorio[],
  preparacion: { id, texto, hecho }[], documentos: DocumentoResumen[], creadoEn
}
CambioActividad = { tipo, titulo, fecha, lugar, casoId, responsableId, recordatorios, notas }
```

### Rutas
| Ruta | Permiso | Respuesta |
|---|---|---|
| `GET /activities` | ver | `{ actividades: ActividadResumen[] }` ordenadas por fecha. La app filtra la semana en el teléfono |
| `GET /activities/:id` | ver | `Actividad` |
| `POST /activities` | editar | **201** `Actividad` (cuerpo `CambioActividad`) |
| `PATCH /activities/:id` | editar | `Actividad` |

### Pedir solo un rango (propuesto para el backend real)
Hoy la API simulada devuelve **todas** las actividades y la app las agrupa por
día una sola vez. Con años de uso eso crece sin límite (más datos que bajar en
cada apertura). Propuesta:

- `GET /activities?desde=2026-11-30T00:00:00-05:00&hasta=2026-12-07T00:00:00-05:00`:
  solo las del rango (la app pide la semana visible y la cachea por semana).
  Máximo 62 días por pedido; si falta `desde` o `hasta`, `400 VALIDACION`.
- `GET /activities/overdue`: plazos y audiencias vencidos sin completar, para
  el aviso "N plazos vencidos" (no dependen de la semana).
- Índice sugerido: `(empresaId, fecha)`.

Cuando esté, la app cambia `consultarActividades` sin tocar la pantalla.

`PATCH` acepta dos formas:
- **El formulario completo** (`CambioActividad`, se reconoce porque trae
  `titulo`).
- **Un cambio rápido**: `{ completada?, preparacion? }`. Es lo que se usa al
  marcar un paso o "Marcar como completada".

Reglas:
- El título lleva de 3 a 120 caracteres.
- La fecha tiene que ser válida.
- El responsable tiene que ser del equipo activo.
- El caso tiene que existir.
- Los recordatorios no se repiten (la app los manda ordenados: 1d, 3d, 1s).

Completar una actividad con caso suma un evento a la trazabilidad de ese caso
("Completada: …").

### El próximo plazo de un caso sale de la agenda
`proximoPlazo` de [casos-clientes](casos-clientes-borrador-frontend.md) ya no
es un dato aparte. Es la actividad **sin completar** de tipo `plazo` o
`audiencia` de ese caso con la fecha más cercana, aunque ya esté vencida. Así
Casos y Agenda nunca se contradicen.

## Búsqueda

`GET /search?q=texto` responde
`{ casos, clientes, documentos, actividades }`. Cada grupo es una lista de
`{ id, titulo, detalle }`:
- `titulo` es lo que la app resalta.
- `detalle` es la línea de abajo (por ejemplo, "N.º 0142 · En trámite" o
  "Empresa · 2 casos").
- Busca sin importar tildes ni mayúsculas.
- Trae hasta **10 por grupo**.
- `q` necesita al menos **2 letras**. Con menos, responde `400 VALIDACION`
  (`campos.q`).
- **Solo busca en los módulos que su rol puede ver**. Los grupos sin permiso
  vuelven vacíos. Si no puede ver ninguno, responde 403.

Dónde busca en cada grupo:

| Grupo | Busca en |
|---|---|
| Casos | Número, título, descripción y nombre del cliente |
| Clientes | Nombre e identificación |
| Documentos | Nombre, resumen y datos extraídos |
| Actividades | Título, notas y lugar |

La app pide los resultados cuando la persona deja de escribir por 300 ms, no
en cada letra. Las búsquedas recientes se guardan solo en el teléfono (hasta
5) y se borran al cerrar sesión y al eliminar la cuenta.

## Asistente jurídico (módulo `asistente_ia`)

**Reemplazado por el contrato de Joel** ([`docs/api/ia.md`](ia.md), PR #67):
`POST /ia/consultar`, `POST /ia/analizar-documento` y `POST /ia/redactar`, con
Asistente IA en `editar`. La propuesta anterior (`/assistant/conversations`,
con el historial en el servidor) se descartó: el backend no guarda el texto de
las consultas.

Cómo lo usa la app:
- **El historial vive en el teléfono** (`features/asistente/historial-local.ts`):
  separado por persona y empresa (`usuario:tid`), como mucho 50 conversaciones
  de 100 mensajes, en un archivo de la carpeta privada de la app. Se borra al
  cerrar sesión. En cada consulta viajan los últimos 20 mensajes en `historial`.
- **Contexto**: desde un caso o un documento, la app manda sus datos en
  `contexto` (`features/asistente/contexto.ts`), hasta 20 000 caracteres.
- **Redactar escrito** guarda el borrador (editable) en el mismo historial, con
  tipo `redaccion`. **Analizar documento** no se guarda: llevaría el texto
  completo del documento al teléfono.
- Hoy el análisis recibe el texto pegado. Pasar un PDF o una foto a texto llega
  con el backend de documentos.
- Las peticiones de IA esperan hasta 75 s (el servidor corta a los 60 s) y
  nunca se reintentan solas: cuentan para el límite por minuto.
- La `advertenciaLegal` del servidor se muestra siempre.

La API simulada (`mock-asistente.ts`) sigue el mismo contrato: valida campos
estrictos y topes, exige el permiso, responde siempre igual a la misma entrada
y nunca repite lo recibido.
