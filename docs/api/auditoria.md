# Contrato de la API: bitácora de auditoría (B46 y B47)

> Responsable backend: Joel · Lo usará la pantalla "Bitácora" (fase
> siguiente). Formato de error y códigos: [`auth.md`](auth.md). Pruebas:
> [`docs/pruebas/backend/permisos-auditoria.md`](../pruebas/backend/permisos-auditoria.md).

La tabla `auditoria` es de **solo inserción**: guarda quién hizo qué, cuándo,
desde qué IP y con qué [dispositivo](auth.md#objeto-dispositivo). Cada fila
se escribe en la misma transacción que la acción: si la acción falla, no
queda fila; si se guarda, queda.

Nunca se guardan contraseñas, tokens, códigos de invitación ni su huella.

## Qué se registra (B46)

| `accion` | Empresa (`tenant_id`) | Cuándo | `detalle` (además de `dispositivo`) |
|---|---|---|---|
| `auth.registro` | — | Se crea una cuenta | — |
| `auth.login` | — | Inicio de sesión correcto | — |
| `auth.login_fallido` | — | Contraseña incorrecta o cuenta suspendida. Sin el correo escrito; el actor solo si la cuenta existe | `motivo`: `credenciales` o `usuario_inactivo` |
| `auth.verificar_correo` | — | Se confirma el correo con el código (B27) | — |
| `auth.cambiar_correo` | — | Se corrige el correo antes de verificarlo (B27) | `correoAnterior`, `correoNuevo` |
| `auth.olvide_contrasena` | — | Se pide un código para cambiar la contraseña (B28), exista o no la cuenta. Sin el correo escrito; el actor solo si la cuenta existe | `emitido` (false si fue antes de 45 s o pasado el tope por hora) |
| `auth.cerrar_otras_sesiones` | — | "Cerrar sesión en otros dispositivos" (B30) | `sesionesCerradas` |
| `auth.restablecer_contrasena` | — | Se cambia la contraseña con el código (B28) | `sesionesCerradas` |
| `usuario.cambiar_foto` | — | Se sube o reemplaza la foto de perfil | `reemplazo`, `tipo` (MIME real), `bytes` |
| `usuario.quitar_foto` | — | Se quita la foto (solo si había una) | — |
| `invitacion.intento` | — | Cada vista previa o canje de un código (cuenta para el límite de 5 por hora) | — |
| `empresa.crear` | la nueva | Se crea una empresa o el espacio personal | `tipo` |
| `empresa.actualizar` | sí | Cambian la razón social o el RUC (B42) | `antes`, `despues` |
| `invitacion.crear` | sí | Se genera un código (B38) | `rolId`, `requiereAprobacion`, `usosMaximos`, `venceEn` |
| `invitacion.revocar` | sí | Se revoca un código (B38) | `usos` |
| `invitacion.canjear` | sí | Alguien canjea un código (B39) | `invitacionId`, `rolId`, `estado` (`en_espera` o `activa`) |
| `membresia.aprobar` | sí | Se aprueba una solicitud (B40) | `rolId`, `rolSolicitadoId`, `enLote` |
| `membresia.rechazar` | sí | Se rechaza una solicitud (B40) | — |
| `membresia.cambiar_rol` | sí | Cambia el rol de un miembro (B41) | `usuarioId`, `rolAnteriorId`, `rolId` |
| `membresia.suspender` | sí | Se suspende a un miembro (B41) | `usuarioId`, `rolId` y, si se escribió, `motivo` |
| `membresia.reactivar` | sí | Se reactiva a un miembro (B41) | `usuarioId`, `rolId` |
| `membresia.quitar` | sí | Se quita a un miembro (B41) | `usuarioId`, `rolId`, `estado` |
| `rol.cambiar_permisos` | sí | Cambia la matriz de un rol (B44) | `cambios`: `{ modulo: { antes, despues } }` |
| `ia.consultar`, `ia.analizar_documento`, `ia.redactar` | sí | Respuesta correcta del asistente de IA ([ia.md](ia.md)). Entidad `consumo_ia` con el id de la fila de `consumos_ia`. **Nunca** guarda el texto de la consulta, del documento ni de la respuesta | `proveedor`, `modelo`, `tokensEntrada`, `tokensSalida`, `duracionMs`, `caracteresEntrada`; en `ia.consultar` también `modo` (`rag_interno` o `busqueda_actualizada`) y, en `rag_interno`, `fragmentos` (cuántos nodos del grafo, nunca sus etiquetas) |
| `grafo.crear_nodo` | sí | Se crea un nodo del grafo ([grafos.md](grafos.md)); reutilizar uno que ya existía no deja fila. Entidad `nodo_grafo` | `tipo` (nunca la etiqueta: puede ser el nombre de un cliente); `clienteId` si el nodo es de un cliente |
| `cliente.crear` | sí | Se registra un cliente ([clientes.md](clientes.md)). Entidad `cliente` | `tipo` (nunca el nombre ni la cédula o el RUC) |
| `tareas.rag_sincronizar` | sí | `POST /tasks/rag/sincronizar` ([tareas.md](tareas.md)). Sin entidad | `alcance` (`propio` o `empresa`), `nodos`, `reindexados`, `duracionMs` (solo cifras) |
| `grafo.crear_arista` | sí | Se crea una relación (no si ya existía). Entidad `arista_grafo` | `relacion`, `origenId`, `destinoId` |
| `grafo.eliminar_nodo` | sí | Se borra un nodo con sus aristas. Entidad `nodo_grafo` | `tipo`, `aristasEliminadas` |
| `grafo.generar_desde_analisis` | sí | Se arma el subgrafo de un documento desde el análisis de IA. Entidad `nodo_grafo` (el documento). Sin título, nombres ni riesgos | `partes`, `riesgos`, `fechasClave`, `nodosCreados`, `aristasCreadas`, `documentoId` y `clienteId` (si llegaron) |

Una acción que no cambia nada (por ejemplo suspender a alguien ya
suspendido) no deja fila.

## GET /audit (B47)

La bitácora de la **empresa activa**, la más nueva primero. Pide el módulo
**Auditoría** en `ver` (de los roles base, solo el Administrador). Responde
`403 ESPACIO_PERSONAL` en el espacio personal.

Solo aparecen los eventos **de esa empresa**: lo que no tiene empresa
(registro, login, intentos de código) es de la persona y no se muestra aquí.

| Parámetro | Reglas |
|---|---|
| `accion` | Exacta (`membresia.suspender`) o todas las de una entidad: `membresia` o `membresia.*`. |
| `usuarioId` | Quién hizo la acción. |
| `desde`, `hasta` | Fecha y hora ISO 8601 con zona, **incluidas**. `hasta` no puede ser anterior a `desde`. |
| `plataforma` | `detalle.dispositivo.plataforma`: `android`, `ios`, `windows`, `macos`, `linux`, `chromeos` o `desconocida`. |
| `cliente` | `detalle.dispositivo.cliente`: `app`, `navegador` o `desconocido`. |
| `limite` | 1 a 100. Por defecto 50. |
| `cursor` | El `siguiente` de la página anterior. |

Los filtros se combinan. Un parámetro desconocido o mal formado responde
`400 VALIDACION` con el campo; un cursor alterado, `400` en `cursor`.

**200 OK**

```json
{
  "eventos": [
    {
      "id": "b2a4c6e8-...",
      "accion": "membresia.suspender",
      "entidad": "membresia",
      "entidadId": "5f3e...",
      "actor": { "id": "8f1c...", "nombre": "Andrea Ruiz Mora" },
      "dispositivo": {
        "plataforma": "windows", "cliente": "navegador", "movil": false,
        "navegador": "Chrome 131", "fuente": "user-agent", "userAgent": "Mozilla/5.0 ..."
      },
      "detalle": { "usuarioId": "1d2e...", "rolId": "7a8b..." },
      "ip": "190.152.10.4",
      "creadoEn": "2026-12-02T15:04:05.123Z"
    }
  ],
  "siguiente": "WyIyMDI2LTEyLTAyVDE1OjA0OjA1LjEyM1oiLCJiMmE0..."
}
```

- `dispositivo` sale aparte; `detalle` trae el resto (ver la tabla de arriba).
- `actor` es `null` si esa persona ya no existe.
- `siguiente` es `null` cuando no hay más páginas. Es un texto opaco: la app
  lo devuelve tal cual en `cursor`.
- Se pagina por fecha e id, no por número de página: si entran eventos
  nuevos mientras alguien lee, no se repiten ni se saltan filas.
