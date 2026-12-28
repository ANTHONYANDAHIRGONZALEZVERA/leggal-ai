# Pruebas del backend

> Regla: cada prueba nueva se anota aquí en el mismo PR que la agrega. Cada
> endpoint nuevo trae una prueba e2e que confirme que otra empresa no ve sus datos.

## Cómo correrlas
Desde `backend/`:

| Comando | Qué hace | Necesita |
|---|---|---|
| `npm test` | Pruebas unitarias (`src/**/*.spec.ts`) | Nada |
| `npm run test:e2e` | Pruebas e2e (`test/**/*.e2e-spec.ts`) con HTTP real | PostgreSQL y Redis de Docker (`docker compose up -d`) |
| `npm run test:cov` | Unitarias con cobertura | Nada |

Antes de la primera vez: `npx prisma generate` (crea el cliente en `src/generated/prisma`).

Las variables de entorno de prueba salen de `test/entorno-pruebas.ts`: primero
se usa el `.env` local si existe y luego se completan las que falten con valores
que solo sirven para pruebas. Así corren igual en tu PC y en CI.

## Herramientas
- **Jest** con `ts-jest`: corre las pruebas escritas en TypeScript.
- **Supertest**: hace peticiones HTTP reales a la app creada en memoria.
- Configuración: `backend/jest.config.ts` (unitarias) y `backend/test/jest-e2e.json` (e2e).

## Casos probados

Por módulo:
- [Autenticación (B05, B06, B07 y B11)](backend/auth.md): register, login, refresh, me, logout y el guard del token.
- [Entrar con Google (B32)](backend/google.md): verificar el idToken, crear la cuenta con los Términos, vincular una cuenta existente (y proteger la que nunca verificó su correo) y aislamiento entre empresas.
- [Cerrar sesión en otros dispositivos (B30)](backend/logout-otros.md): cierra las demás sesiones, cuenta solo las abiertas, desactiva sus tokens push y no toca a otras personas.
- [RLS y aislamiento entre empresas (B36 y B37)](backend/rls-aislamiento.md): sin contexto PostgreSQL no muestra filas; desde una empresa no se ve ni se toca otra aunque falte el filtro; los flujos que cruzan empresas siguen funcionando.
- [Despliegue en producción (B15–B17, B23, B25, B50)](backend/despliegue.md): imagen y compose de producción en Docker Desktop, HTTPS con Caddy, usuario restringido de PostgreSQL con RLS, y respaldo cifrado con restauración.
- [Seguridad HTTP (B12)](backend/seguridad-http.md): cabeceras de helmet, CORS en desarrollo y producción, y límite global con su 429 y Retry-After.
- [Estado del servidor (B21)](backend/salud.md): `/health/live` y `/health/ready` con PostgreSQL y Redis, fallas y tiempo máximo.
- [Roles y permisos (B08 y adelanto de B43)](backend/permisos.md): seed de roles base y guard `@RequierePermiso()`.
- [Empresas, códigos, onboarding y switch-tenant (B34, B35, B39 y B45)](backend/empresas.md): crear empresa o espacio personal, unirse con código, solicitudes, onboarding y cambio de empresa.
- [Códigos de invitación y solicitudes de acceso (B38 y B40)](backend/administracion.md): generar, listar y revocar códigos; aprobar (una o todas) y rechazar solicitudes; permisos y espacio personal.
- [Miembros y datos de la empresa (B41 y B42)](backend/miembros.md): lista con búsqueda y filtros, detalle, cambiar rol, suspender, reactivar y quitar con la regla del último Administrador; datos, edición y contadores de la empresa.
- [Caché de permisos, permisos por rol y bitácora (B43, B44, B46 y B47)](backend/permisos-auditoria.md): caché en Redis con invalidación y caída de Redis; matriz por rol con sus reglas; eventos de la bitácora y `GET /audit` con filtros y cursor.
- [Códigos por correo (B27, B28 y B29)](backend/codigos-correo.md): verificar el correo, reenviar, cambiar el correo, recuperar la contraseña sin revelar qué correos existen, límites y plantillas de correo.
- [Foto de perfil y avisos push](backend/avatar-notificaciones.md): subida con firma real y tope de 5 MB, reemplazo y borrado sin huérfanos, tokens push por sesión y avisos al aprobar o rechazar solicitudes.
- [Asistente de IA](backend/ia.md): consultar, analizar documento, redactar y consumo mensual; permisos, validación, aislamiento por RLS de `consumos_ia`, bitácora sin texto, fallas del proveedor (503/502), RAG interno sobre el grafo con aislamiento entre empresas, búsqueda web con Gemini nativo, límite por persona y prueba de humo con Gemini real.
- [Grafo de conocimiento jurídico](backend/grafos.md): nodos y aristas idempotentes, recorrido recursivo por profundidad (1 a 3), filtros y límite, borrado en cascada, generación desde el análisis de IA, permisos por rol (Solo lectura ve pero no escribe), bitácora sin texto y aislamiento entre empresas (API, RLS y llaves compuestas). Por cliente: vista local aislada, `clienteId` de otra empresa rechazado, sin aristas entre clientes y consulta global del RAG dentro de la empresa.
- [Clientes, versión mínima](backend/clientes.md): cédula y RUC, duplicados (409), permisos por rol, bitácora sin datos personales y aislamiento entre empresas (API y RLS).
- [Tareas programadas](backend/tareas.md): limpieza de sesiones y códigos vencidos, revisión del índice del RAG, `CRON_HABILITADO`, candados contra ejecuciones solapadas y `POST /tasks/rag/sincronizar` con permisos y aislamiento entre empresas.
- [Consultas de @usuario (B33)](backend/usuarios.md): disponibilidad, sugerencias y su límite por persona.

### Dispositivo en jsonb (observación del tutor) — 2026-11-29

Rama `refactor/auditoria-useragent-jsonb`. El enum `dispositivo` pasa a un
objeto en jsonb detectado con `User-Agent` y Client Hints
([contrato](../api/auth.md#objeto-dispositivo)).

Unitarias (`src/comun/peticion/dispositivo.spec.ts`, ✅ 23 de 23), con
cabeceras reales de cada cliente:

| Qué se prueba | Esperado |
|---|---|
| Client Hints | Chrome en Windows y Android (con el UA congelado "Android 10; K"): plataforma, móvil y marca salen de `Sec-CH-UA-*`; Edge gana a "Chromium" y pierde "Microsoft"; solo relleno → Chromium; plataforma desconocida → completa con el UA |
| User-Agent | Safari y Chrome en iPhone, Safari en Mac, Firefox en Linux, Samsung Internet, Edge sin hints y Chromebook; la app (`okhttp`, `CFNetwork`, Expo Go) queda como `cliente: "app"` sin navegador; recorta a 256 caracteres; cabecera repetida usa la primera |
| `X-Dispositivo` | Solo da la plataforma si las cabeceras nativas no la dicen; `web` solo marca navegador; nunca pisa al UA; un valor raro se ignora |

E2E:

| Archivo | Caso | Resultado |
|---|---|---|
| `test/auth.e2e-spec.ts` | Registro con Chrome en Android (UA + Client Hints, `X-Dispositivo: ios` de distractor): `sesiones.dispositivo` es el objeto completo con `fuente: "client-hints"` | ✅ |
| `test/auth.e2e-spec.ts` | Registro solo con `X-Dispositivo: android`: la sesión queda `android`/`app` (respaldo) | ✅ |
| `test/infraestructura.e2e-spec.ts` | `okhttp` → objeto de la app en Android; solo `X-Dispositivo: ios` → `fuente: "x-dispositivo"` | ✅ |
| `test/administracion-empresa.e2e-spec.ts` | `invitacion.crear` guarda `detalle.dispositivo` junto a los datos de la acción; el intento de B39 desde Safari en iPhone guarda `{ dispositivo: { ..., navegador: "Safari 18" } }` | ✅ |

Migración (`20261130022949_auditoria_dispositivo_jsonb`) probada en una base
temporal con filas de `auditoria` (`ios`, `web` con `detalle` previo,
`desconocido`): cada valor se convierte al objeto y el `detalle` anterior se
conserva. En la base local convirtió 8 sesiones (4 `android`, 4 `desconocido`).

### Infraestructura común (B05, PR de infraestructura) — 2026-11-20

Unitarias:

| Archivo | Qué prueba | Resultado |
|---|---|---|
| `src/config/entorno.spec.ts` | Valores por defecto del contrato (15 min, 30 días, 30 s de gracia); conversión a número; rechazo de `JWT_SECRETO` corto y de una `DATABASE_URL` que no es PostgreSQL; el error lista todas las variables que faltan **sin mostrar sus valores** | ✅ 5 de 5 |
| `src/comun/validacion/validacion-zod.pipe.spec.ts` | Datos válidos pasan; error `400 VALIDACION` con un mensaje por campo; campos que sobran (por ejemplo `tenantId`) quedan marcados; mensajes por defecto en español; cuerpo que no es objeto | ✅ 5 de 5 |
| `src/comun/peticion/contexto-peticion.spec.ts` | Arma el dispositivo, lee `X-Version-App` e IP; sin cabeceras no rechaza; versiones mal formadas se ignoran; `detalleConDispositivo` agrega el dispositivo sin perder los datos de la acción y sin que se pueda pisar (actualizado en el refactor de dispositivo) | ✅ 9 de 9 |

E2E (`test/infraestructura.e2e-spec.ts`, con la app completa):

| Caso | Esperado | Resultado |
|---|---|---|
| `ErrorApi` lanzado en un controlador | `409 { codigo: "CORREO_EN_USO", mensaje, campos: null }` | ✅ |
| Cuerpo inválido con Zod | `400 VALIDACION` con `campos` por campo, incluido el que sobra | ✅ |
| JSON mal formado | `400 SOLICITUD_INVALIDA` con `campos: null` (desde B11; antes `VALIDACION`) | ✅ |
| Ruta inexistente | `404 NO_ENCONTRADO` | ✅ |
| Error inesperado | `500 ERROR_INTERNO` sin el detalle interno en la respuesta | ✅ |
| Cabeceras de la app | `dispositivo` como objeto (desde `User-Agent`; `X-Dispositivo` solo de respaldo) y `versionApp` leídos | ✅ |
| `PrismaService` contra PostgreSQL | `SELECT 1` responde por el adaptador `pg` | ✅ |

Aislamiento entre empresas: no aplica todavía; esta PR no agrega endpoints con datos.

Verificado a mano con el servidor compilado: arranca y responde `404` con el
formato del contrato; sin `JWT_SECRETO` ni versiones legales, se niega a
arrancar y lista las variables que faltan.
