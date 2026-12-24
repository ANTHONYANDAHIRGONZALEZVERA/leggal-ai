# Ajustes y Privacidad: borrador del frontend

> **Propuesta, no contrato.** La escribió el frontend para "Ajustes" y
> "Privacidad y datos", y ya la usa la API simulada
> (`frontend/src/services/api/mock-cuenta.ts`). Cuando Joel escriba el
> contrato, ese manda: se ajusta la app y se borra este archivo.

Formato de error: el de [`auth.md`](auth.md#formato-de-error-estándar). Todas
las rutas son protegidas y **no exigen `tid`**: son de la persona, no de una
empresa.

## `GET /users/me/ajustes`
```json
{
  "asistente": { "voz": "femenina", "velocidad": 2, "citarSiempre": true },
  "notificaciones": { "plazos": true, "asignaciones": true, "resumenDiario": false }
}
```
- `voz`: `femenina` | `masculina` | `neutra`.
- `velocidad`: entero de 0 (muy lenta) a 4 (muy rápida); 2 es la normal.
- `notificaciones.plazos` y `resumenDiario` son los mismos que el onboarding
  (5/5) ya guarda en `Perfil` (`notificarPlazos`, `resumenDiario`). Faltan en
  Prisma: `voz`, `velocidad`, `citarSiempre` y `notificaciones.asignaciones`.

## `PATCH /users/me/ajustes`
Parcial: solo lo que cambió (la app guarda al tocar cada opción).
```json
{ "notificaciones": { "resumenDiario": true } }
```
- **200**: los ajustes completos.
- **400 VALIDACION**: clave desconocida o valor del tipo equivocado, con
  `campos.asistente` o `campos.notificaciones`.

**No va al servidor:** "Animaciones reducidas" (es de cada teléfono) y el tema
(la app es solo modo claro por ahora).

## `GET /users/me/consentimientos` y `PATCH` (parcial)
```json
{ "iaConDocumentos": true, "novedadesCorreo": false }
```
LOPDP: la persona los da y los retira cuando quiera. El backend debería
guardar **cuándo** cambió cada uno (prueba del consentimiento).

- **`iaConDocumentos` se respeta en la app** (20 dic). Apagado:
  - no se puede subir un archivo para analizarlo ni usar "Analizar con IA";
  - no se puede preguntar en el chat de un documento, así que su resumen y sus
    datos no viajan en `contexto` ni en `historial`;
  - se sigue pudiendo ver lo ya extraído, subir a Docs sin analizar y pegar un
    texto a mano en "Analizar".

  Si la app no puede leer este permiso (sin la ruta, con error), lo toma como
  un **no**: hasta que exista `GET /users/me/consentimientos`, con el backend
  real quedan bloqueadas esas funciones.
- **Falta en el backend: exigirlo también en el servidor.** La app se puede
  saltar. Proponemos **403 `SIN_CONSENTIMIENTO_IA`** en
  `POST /documents/:id/analyze` cuando quien lo pide lo tiene apagado; la API
  simulada ya responde así. `/ia/consultar` recibe el `contexto` como texto y
  no puede saber si salió de un documento: para exigirlo ahí haría falta un
  campo como `documentoId`. Joel decide.
- `metricasUso` se quitó el 20 dic: la app no recoge métricas de uso y no se
  pide permiso para algo que no existe. Si algún día se agregan, vuelve.
- **Falta en el backend:** el correo mensual de novedades. Hoy el interruptor
  solo guarda la elección. Cuando exista, se envía solo a quien tenga
  `novedadesCorreo` en `true`, como máximo una vez al mes y con una forma de
  darse de baja en el mismo correo.

## `POST /users/me/exportar-datos`
- **202** `{ "correo": "ana@empresa.com" }`: el archivo se prepara aparte y el
  enlace llega a ese correo (derecho de portabilidad).
- **Falta en el backend:** todo. Hoy la API simulada responde 202 y la app dice
  "Te enviamos el enlace de descarga a tu correo", pero no se arma ningún
  archivo ni sale ningún correo. Hace falta prepararlo en segundo plano
  (perfil, casos y documentos), con un enlace que venza y sirva solo a esa
  persona, y sin datos de empresas donde ya no tiene acceso.

## `DELETE /users/me`
Cuerpo: `{ "confirmacion": "ELIMINAR" }` (la misma palabra que escribe en la app).
- **204**: cuenta eliminada; todas sus sesiones dejan de servir (401) y su
  @usuario queda libre. La app borra lo guardado y vuelve al login.
- **400 VALIDACION**, con `campos.confirmacion`, si la palabra no es exacta.
- **409 ULTIMO_ADMINISTRADOR**: es el único Administrador activo de alguna
  empresa. Primero tiene que pasar la administración a otra persona. Su espacio
  personal no cuenta: se elimina con la cuenta.
- Los registros de auditoría de cada empresa se conservan según su política
  (texto del diseño).

## Pendiente de ACCONS
- Correo de soporte (la app usa `soporte@leggal.ai` provisional, en
  `frontend/src/features/ayuda/soporte.ts`).
- Texto final de Términos y Privacidad (F20): razón social, correo de
  privacidad y fecha de vigencia, hoy entre corchetes como en el diseño.
