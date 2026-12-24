# Pruebas: foto de perfil y avisos push

> Contrato que se prueba: [`docs/api/usuarios.md`](../../api/usuarios.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-05 · Rama: `feat/avatar-notificaciones-expo` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/almacenamiento/almacenamiento.spec.ts` | 25 | ✅ |
| Unitarias | `src/notificaciones/notificaciones.spec.ts` | 22 | ✅ |
| Unitarias | `src/auth/usuario-api.spec.ts` (`fotoUrl`) | 1 nuevo | ✅ |
| E2E (PostgreSQL real) | `test/avatar-notificaciones.e2e-spec.ts` | 25 | ✅ |

Las e2e usan correos `@pruebas-avatar.leggal.test`. `test/entorno-pruebas.ts`
impone `ALMACENAMIENTO_TRANSPORTE=memoria` y `NOTIFICACIONES_TRANSPORTE=memoria`
**sobre el `.env`**: las fotos no tocan el disco y ningún aviso sale a Expo.
Al terminar se borran las empresas, la bitácora, las personas (sus tokens push
caen en cascada) y el código de recuperación por la huella del correo.

Los avisos se envían después de responder, así que las pruebas esperan (hasta
3 s) a que lleguen al transporte en memoria.

## Unitarias

**Firma de imágenes y claves** (`almacenamiento.spec.ts`):
- Reconoce JPEG, PNG y WEBP por sus bytes.
- Rechaza un ejecutable de Windows, un ELF, un script, HTML, PDF, GIF, un WAV
  (que también es RIFF), un archivo vacío y un JPEG cortado.
- La clave la arma el servidor (carpeta, persona, UUID nuevo en cada subida).
- Rechaza claves con `../`, rutas absolutas, otra extensión o un nombre que no
  es UUID.
- Almacenamiento local: guarda, lee y borra dentro de su carpeta; borrar dos
  veces no falla; nunca pisa un archivo; una clave con `../` no escribe nada.
- `local` por defecto, `memoria` para pruebas; en producción `memoria` no
  arranca.

**Avisos push** (`notificaciones.spec.ts`):
- Formato del token: acepta `ExponentPushToken[...]` y `ExpoPushToken[...]`;
  rechaza vacíos, con texto de más, comillas, otros proveedores y más de 255
  caracteres; solo `android` o `ios`, sin campos de más.
- Textos: solo empresa y resultado; `data` con tipo, id y estado.
- Transporte de Expo: URL, cabecera `Authorization` solo con
  `EXPO_ACCESS_TOKEN`, canal `avisos`, lectura de tickets, lotes de 100 (205
  avisos → 3 peticiones), error sin el cuerpo de la respuesta.
- Elección del transporte; en producción `expo` por defecto y `consola` no
  arranca.
- `avisar()`: envía a cada teléfono activo, da de baja solo los
  `DeviceNotRegistered`, no llama a Expo sin teléfonos y nunca lanza.

## E2E

| Caso | Qué confirma |
|---|---|
| Sin sesión | Las 4 rutas responden `401 NO_AUTENTICADO`. |
| Subir JPEG | 200 con `fotoUrl`; se sirve con `image/jpeg`, `nosniff` e `immutable`; `/auth/me` la muestra; bitácora sin empresa. |
| PNG y WEBP | La extensión sale de los bytes, no del nombre (`foto.jpg` con PNG queda `.png`). |
| Ejecutable renombrado | `foto.jpg` con `Content-Type: image/jpeg` → 400 en `campos.foto`; no se guarda nada. |
| Más de 5 MB | 413 `ARCHIVO_MUY_GRANDE`; no se guarda nada. Exactamente 5 MB sí entra. |
| Campo equivocado | Sin archivo, en el campo `file` o con dos archivos → 400 en `campos.foto`. |
| Reemplazo | La URL anterior responde 404 y solo queda el archivo nuevo. |
| Tres subidas a la vez | Queda un solo archivo, el que apunta la base. |
| Quitar | 204, `fotoUrl: null`, archivo borrado; repetir es idempotente y no duplica la bitácora. |
| Aislamiento | El admin de otra empresa no borra ni ve la foto ajena. |
| Rutas de archivo | Nombre que no es UUID, `.html`, `..%2F` → 404 `NO_ENCONTRADO`. |
| Límite | La subida 11 en una hora → 429 con `Retry-After`. |
| Registrar token | Ligado al `sid` de la sesión; repetir actualiza la plataforma. |
| Formato inválido | 400 en `campos.token` y `campos.plataforma`. |
| Mismo teléfono, otra cuenta | El token pasa a la cuenta nueva. |
| DELETE | Desactiva solo los de esta sesión; registrar de nuevo lo reactiva. |
| Logout | Desactiva el token de esa sesión. |
| Restablecer la contraseña | Desactiva los tokens de **todas** las sesiones. |
| Aprobar | Llega el aviso con el nombre de la empresa y `data` con tipo, id y estado. |
| Rechazar | Aviso "no fue aprobada". |
| Aprobar todas | Un aviso a cada persona. |
| `DeviceNotRegistered` | El token queda inactivo. |
| Expo caído | La aprobación responde 200 y queda guardada; el token sigue activo. |
| Sin teléfono | No se envía nada y no falla. |

## Verificación completa

| | Resultado |
|---|---|
| `npm run build`, `tsc`, Prettier | ✅ |
| `npm run lint` | ✅ sin avisos |
| `npm test` | ✅ 341 de 341 |
| `npm run test:e2e` | ✅ 269 de 269 |
