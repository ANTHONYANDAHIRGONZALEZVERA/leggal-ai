# Pruebas: entrar con Google (B32)

> Contrato que se prueba: [`docs/api/auth.md`](../../api/auth.md#post-authgoogle-b32).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-08 · Rama: `feat/B32-google` · Responsable: Joel

## Resumen

| Tipo | Archivo | Casos | Resultado |
|---|---|---|---|
| Unitarias | `src/auth/google/google.spec.ts` | 11 | ✅ |
| E2E (PostgreSQL real) | `test/google.e2e-spec.ts` | 18 | ✅ |

En las e2e, Google se reemplaza por un verificador falso (sin red): cada
"idToken" de prueba es una llave de una tabla de cuentas. Lo que hace la
librería de Google se prueba en las unitarias, con `OAuth2Client` simulado.
Todo cuelga de `@pruebas-b32.leggal.test` y se borra al terminar.

## Unitarias

| Qué se prueba | Esperado |
|---|---|
| Verificador | Llama a `verifyIdToken` con **nuestro ID de cliente** como destinatario y devuelve `sub`, correo, nombre recortado y `correoVerificado` |
| Token rechazado por la librería (firma, vencido, otra app) | `null` → 401 |
| Sin `sub` o sin correo | `null`; `email_verified` distinto de `true` cuenta como no verificado |
| No se pueden bajar las llaves de Google | `GoogleNoDisponible` (→ 503), sin confundirlo con un token falso |
| Google acepta la conexión pero no responde | Cada pedido de llaves tiene tope de 3 s (`ESPERA_GOOGLE_MS`); con los reintentos de la librería se corta en unos 10 s con `GoogleNoDisponible` (→ 503), en vez de quedar colgado |
| Nombre de una cuenta nueva | El de Google; si falta o tiene menos de 3 letras, la parte del correo antes de la @; máximo 80 |
| `GOOGLE_CLIENT_ID` | Opcional en desarrollo, con formato `….apps.googleusercontent.com`; obligatorio en producción |

## E2E

| Caso | Esperado |
|---|---|
| Sin `idToken`, vacío, con `tenantId` o con `aceptaTerminos: false` | 400 `VALIDACION` |
| Token que Google no reconoce | 401 `GOOGLE_TOKEN_INVALIDO` |
| Google no responde / sin `GOOGLE_CLIENT_ID` | 503 `GOOGLE_NO_DISPONIBLE` |
| Correo sin verificar en Google | 403 `GOOGLE_CORREO_NO_VERIFICADO` y no crea nada |
| Cuenta nueva sin `aceptaTerminos` | 422 `TERMINOS_REQUERIDOS` y no crea nada |
| Cuenta nueva con `aceptaTerminos` | 200: correo verificado, **sin contraseña**, identidad de Google, Términos y Privacidad aceptados, bitácora `auth.registro` y `auth.login` con `metodo: google`, `tid` nulo; `/auth/me` y `refresh` funcionan; el login con contraseña da 401 |
| Segunda vez | La misma cuenta, sin pedir los Términos y sin duplicar la identidad |
| Correo de Google cambiado | Entra a la misma cuenta (se busca por el id de Google) |
| Correo en mayúsculas y sin nombre | Se guarda en minúsculas; el nombre es la parte antes de la @ |
| Dos pedidos a la vez con la misma cuenta nueva | Los dos 200, una sola cuenta |
| Cuenta con contraseña y correo verificado | Vincula; la contraseña y la sesión anterior siguen sirviendo; `auth.google_vinculado` con `correoSinVerificar: false` |
| Cuenta con contraseña y correo **sin** verificar (alguien registró el correo antes que su dueño) | Vincula, verifica el correo, **borra la contraseña y cierra las sesiones** anteriores (refresh y token de acceso dan 401); la sesión de Google sirve |
| Cuenta suspendida | 403 `USUARIO_INACTIVO` y `auth.login_fallido` con `metodo: google` |
| **Aislamiento entre empresas** | Quien entra con Google vuelve a su última empresa; otra persona que entra con Google queda sin empresa, `GET /members` da 403 `EMPRESA_NO_ELEGIDA` y `switch-tenant` a la empresa ajena da 403 `SIN_ACCESO_EMPRESA` |

## Pendiente

- Probar con un idToken real desde la app (build de desarrollo, F28) contra
  el backend local con `GOOGLE_CLIENT_ID` definido.
