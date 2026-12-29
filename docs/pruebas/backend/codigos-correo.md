# Pruebas: códigos por correo (B27, B28 y B29)

> Contrato que se prueba:
> [`docs/api/auth.md`](../../api/auth.md#códigos-por-correo-b27-b28-y-b29).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-05 · Rama: `feat/B27-B28-B29-correos` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/auth/codigos/codigo-correo.spec.ts` | 4 | ✅ |
| Unitarias | `src/correo/correo.spec.ts` | 26 (9 de SMTP, 2026-12-23) | ✅ |
| Unitarias | `src/auth/esquemas.spec.ts` (bloque de códigos) | 8 nuevos | ✅ |
| E2E (PostgreSQL real) | `test/codigos-correo.e2e-spec.ts` | 23 | ✅ |

Las e2e usan correos `@pruebas-b27.leggal.test`. Los correos no salen: con
`CORREO_TRANSPORTE=memoria` (que `test/entorno-pruebas.ts` impone **sobre el
`.env`**, para que nunca se manden correos de verdad desde las pruebas)
quedan en memoria y de ahí se leen los códigos. Al terminar se borran las
personas (sus códigos de verificación caen en cascada), los códigos de
recuperación por la huella de cada correo usado y la bitácora, incluidas las
filas sin actor (`forgot` y login sin cuenta) por la hora de inicio.

Todas las peticiones de prueba salen de `127.0.0.1`, así que la suite usa su
propia app con límites por IP amplios (`LIMITES_RECUPERACION` se inyecta), y
otra con límite 2 para probar justamente ese límite.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Generar código | 6 dígitos con ceros a la izquierda; 2000 seguidos casi sin repetir |
| HMAC del código | No contiene el código; cambia con el dueño, el secreto y el código |
| Comparar | Solo coincide con el código y el dueño correctos; un valor guardado raro no lanza |
| Huella del correo | Igual con mayúsculas o espacios; no contiene el correo; distinta del hash de un código |
| Plantillas | Las dos con el código (asunto, texto `004 817` y HTML), los 10 minutos, saludo con el primer nombre y **sin enlaces**; el nombre `<script>` sale escapado; sin nombre saluda igual; la recuperación avisa que se cierran las sesiones |
| Transporte en memoria | Guarda en el acto y devuelve el último código por dirección |
| Transporte Resend | Llama a la API con la clave, el remitente, texto y HTML; un 422 es un error con el estado y **sin el cuerpo** (que puede repetir el correo) |
| `CorreoService` | Un envío que falla devuelve `false`, no lanza, y el log no muestra el código |
| Transporte SMTP (Brevo) | Puerto 587: `secure: false` y `requireTLS: true` (STARTTLS obligatorio), con usuario y clave del entorno; 465: TLS desde el inicio. Envía remitente, destinatario, asunto, texto y HTML. Un rechazo es un error con el código (`EAUTH (535)`) y **sin la respuesta del servidor**. El envío completo tiene un tope de 10 s (`ETIMEDOUT`), aunque cada paso responda a tiempo, y el temporizador no queda corriendo. Nodemailer simulado: sin red |
| Elegir transporte | Sin clave → consola; con clave → resend; `smtp`, `memoria` y `consola` explícitos |
| Entorno | En producción no arranca con `consola` ni `memoria` (sí con `resend` o `smtp`); `resend` sin clave no arranca; `smtp` sin host, usuario o clave no arranca (sin mostrar valores); puerto 587 por defecto y uno inválido no arranca; remitente por defecto |
| Esquemas | Código con espacios al pegar; rechaza 5, 7, letras, vacío y guion; correo recortado y en minúsculas; reset con las reglas de contraseña del registro y sin campos de más |

## E2E

### Verificar el correo (B27)

| Caso | Esperado | Resultado |
|---|---|---|
| Registrarse | Llega el correo con el código; en la base solo el HMAC, `intentos: 0`, vida de exactamente 10 minutos | ✅ |
| Verificar | Equivocado → `400 CODIGO_INCORRECTO` con `campos.codigo`; correcto → `200` con `correoVerificado: true`, bitácora con dispositivo; después 200 aunque el código esté mal (idempotente); `/auth/me` lo confirma | ✅ |
| 5 intentos | El sexto → `429`, **aun con el código correcto**; quedan 5 contados | ✅ |
| 8 intentos simultáneos | Nunca más de 5 cuentan; el resto `429` | ✅ |
| Vencido | `410 CODIGO_EXPIRADO` | ✅ |
| Reenviar | Antes de 45 s → `429 ESPERA_REENVIO` con `Retry-After` entre 41 y 45; después, otro correo, el código anterior ya no sirve y el nuevo sí | ✅ |
| Tope por hora | El sexto código de la hora → `429 ESPERA_REENVIO` con `Retry-After` de casi una hora; 5 correos | ✅ |
| Ya verificado | Reenviar → `204` sin correo | ✅ |
| Sin token | `401` en las tres rutas privadas | ✅ |

### Cambiar el correo (B27)

| Caso | Esperado | Resultado |
|---|---|---|
| Cambiar | `200` con el correo nuevo (en minúsculas); código al nuevo; el del anterior ya no sirve; bitácora con los dos correos; login con el nuevo sí, con el anterior no | ✅ |
| Correo de otra cuenta | `409 CORREO_EN_USO` con `campos.correo` | ✅ |
| Ya verificado | `409 CORREO_YA_VERIFICADO` | ✅ |
| Mismo correo | Cuenta como reenviar: `429 ESPERA_REENVIO` | ✅ |
| Mal escrito | `400 VALIDACION` en `correo` | ✅ |

### Recuperar la contraseña (B28): controles de simetría

| Caso | Esperado | Resultado |
|---|---|---|
| **Sin `forgot` previo** | Con y sin cuenta: `410` **idénticos** (estado, cuerpo y cabeceras) | ✅ |
| `forgot` | `204` en los dos; un código pendiente en los dos, por huella y sin persona; el correo sin cuenta no aparece en la base; correo **solo** a la cuenta | ✅ |
| **Después de `forgot`** | Equivocado: `400` idénticos; sexto intento: `429` idénticos (aunque el de la cuenta sea el correcto); vencido: `410` idénticos | ✅ |
| **Sin cuenta, el código correcto** | La prueba recupera el código real probando el millón de combinaciones contra el HMAC guardado: responde `400 CODIGO_INCORRECTO`, cuenta el intento y no aparece ninguna cuenta | ✅ |
| `forgot` muy seguido | Tres pedidos (uno en mayúsculas y con espacios): `204` los tres, un solo código y un solo correo | ✅ |
| Reset correcto | `204`; **las dos sesiones** cerradas (refresh → `401 SESION_REVOCADA`, token de acceso → `401`); contraseña vieja no, nueva sí; correo verificado; bitácora con `sesionesCerradas: 2` y sin la contraseña; el código no sirve dos veces (`410`) | ✅ |
| Validación | Contraseña corta, código con letras, campo de más y correo mal escrito → `400 VALIDACION` | ✅ |
| Bitácora de `forgot` | Fila con y sin cuenta, sin el correo escrito | ✅ |
| **Límite por IP** | Con límite 2: el tercer `forgot` y el tercer `reset` → `429 DEMASIADOS_INTENTOS` con `Retry-After` | ✅ |
