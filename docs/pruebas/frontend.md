# Pruebas del frontend

> Regla: cada prueba nueva se anota aquí en el mismo PR que la agrega.

## Cómo correrlas
Desde `frontend/`:

| Comando | Qué hace |
|---|---|
| `npm test` | Corre todas las pruebas una vez |
| `npm run test:vigilar` | Las vuelve a correr al guardar un archivo (para trabajar) |
| `npm run tipos` | Revisa los tipos de TypeScript |
| `npm run lint` | Revisa estilo y errores comunes con ESLint |

GitHub corre pruebas, tipos, lint y el build (`expo export`) en cada PR con el
workflow `.github/workflows/ci.yml`. Si alguno falla, la PR no se fusiona y el
workflow deja un comentario con el error.

## Herramientas
- **Jest** con el preset `jest-expo`: corre las pruebas.
- **React Native Testing Library**: dibuja el componente en memoria y lo usa
  como una persona (busca por texto o por etiqueta de accesibilidad, toca,
  escribe). Así las pruebas también revisan que la app sea accesible.
- Configuración en `frontend/package.json` (clave `jest`) y `frontend/jest.setup.ts`.

## Dónde van
- Junto al código que prueban, en una carpeta `__tests__`, con nombre
  `<archivo>-test.ts` o `<archivo>-test.tsx`.
- **Nunca dentro de `src/app/`**: Expo Router trataría el archivo como una
  pantalla. Las pruebas de pantallas van en `src/features/<área>/__tests__/`.
- Ayudantes para pruebas (no son pruebas): `src/pruebas/`. `renderizar()` dibuja
  una pantalla con los mismos proveedores que la app (TanStack Query).

## Qué se reemplaza en las pruebas (y por qué)
| Qué | Por qué |
|---|---|
| `Icono`, `Esfera`, `Ondas`, `Anillo`, ilustraciones del 3/5 | Se dibujan con Skia, un motor gráfico nativo que no existe en Jest. Son decoración y no cambian el comportamiento. |
| `expo-router` (`router`, `Link`) | La navegación real necesita todo el árbol de rutas; basta comprobar a dónde intenta ir la pantalla. |
| `react-native-safe-area-context` | Usa el mock oficial de la librería (márgenes del teléfono con valores fijos). |
| Reanimated | Su resolver de Jest (`react-native-reanimated/jest/resolver`) carga la versión en JavaScript. |
| Gesture Handler | Su `jestSetup` oficial (en `package.json`) reemplaza la parte nativa. Además, `jest.setup.ts` le da a Worklets un hilo de UI vacío: Gesture Handler lo pide al cargarse y en Jest no existe. Los gestos se simulan con `fireGestureHandler`. |
| `expo-secure-store` | El almacén cifrado del teléfono no existe en Jest: `jest.setup.ts` lo reemplaza por uno en memoria. |
| `@expo/ui` | Dibuja vistas nativas (SwiftUI / Compose) que en Jest quedan como cajas vacías sin texto. `jest.setup.ts` lo reemplaza: la hoja muestra su contenido solo si está abierta y los botones se pueden tocar. |
| `Alert.alert` | El diálogo nativo no existe en Jest: las pruebas lo espían y "tocan" el botón que corresponde (por ejemplo, "Sí, cancelar"). |
| `expo-notifications` y el permiso del 5/5 | El aviso del sistema no existe en Jest. `permiso-test` reemplaza el módulo; la pantalla reemplaza `features/notificaciones/permiso` (ya probado aparte). El `Switch` se mueve con `fireEvent(…, 'valueChange')`: con un toque simulado no cambia y la prueba pasaría sin probar nada. |
| `@react-native-google-signin/google-signin` | El selector de cuentas de Google es nativo. `google-test` (servicios) reemplaza la librería; las pantallas reemplazan `pedirTokenGoogle` y la API simulada lee el correo de un idToken de prueba (sin firma). |
| `expo-image-picker`, `expo-image-manipulator` | La galería, la cámara y el recorte son del sistema. Se reemplazan por dobles que devuelven una foto o registran qué se les pidió. |
| `expo-document-picker` | El selector de archivos es del sistema: `jest.setup.ts` lo reemplaza por uno que cancela; cada prueba dice qué archivo "eligió". |
| `@expo/ui/community/datetime-picker` | En Android abre un diálogo nativo. `jest.setup.ts` lo cambia por un botón "Confirmar fecha/hora" que devuelve la fecha que la prueba deja en `globalThis.__fechaElegida`. |
| Backend | Las pantallas usan la **API simulada real** (F11), no un doble: en Jest no hay `EXPO_PUBLIC_API_URL`. Cada prueba la deja en limpio con `reiniciarMock()` y cierra la sesión. El cliente se prueba aparte con un transporte falso. |

## Pruebas actuales (878)

> **Tiempos (16 dic):** `findBy`/`waitFor` esperan hasta 5 s y cada prueba hasta 20 s (`jest.setup.ts`). Con 1 s fallaban pruebas sueltas con la PC cargada (le pasó a Joel en la #73). También se arreglaron 4 pruebas que no esperaban: botones que salen al llegar los permisos (Documentos), el rol que vuelve tras un error (Miembros) y la cuenta regresiva "0:45", que corre con el reloj real. Las 66 suites pasaron 4 veces seguidas.


### Medidor de seguridad: `src/features/auth/__tests__/seguridad-contrasena-test.ts` (6)
Función `medirContrasena` del Registro (F08).
| Prueba | Qué asegura |
|---|---|
| Contraseña vacía | No llena barras ni muestra palabra |
| Menos de 8 caracteres | "Débil" en rojo, aunque mezcle mayúsculas, números y símbolos |
| 8 minúsculas | Cumple el mínimo pero solo llega a "Regular" |
| Con número o mayúsculas | Sube a "Buena" |
| 12+ caracteres y mezcla de tipos | "Fuerte"; también fija el límite entre "Buena" y "Fuerte" |
| Espacios como símbolos | Una frase como "mi casa azul" se premia ("Buena") |

### Reglas de los formularios: `src/features/auth/__tests__/esquemas-test.ts` (9)
Esquemas de Zod de Login (F07) y Registro (F08).
| Prueba | Qué asegura |
|---|---|
| Login: limpia el correo | " Ana@Empresa.COM " se guarda como "ana@empresa.com" |
| Login: correo inválido | Mensaje "Ingresa un correo válido" |
| Login: contraseña vacía | Mensaje "Ingresa tu contraseña" |
| Registro: datos correctos | Un registro completo pasa |
| Registro: nombre corto | Menos de 3 letras (sin contar espacios) da "Ingresa tu nombre completo" |
| Registro: nombre largo | Más de 80 caracteres da "Máximo 80 caracteres" |
| Registro: contraseña corta | 7 caracteres falla y 8 pasa (borde exacto) |
| Registro: contraseña larga | Más de 72 falla (límite de bcrypt en el backend) |
| Registro: Términos | Sin aceptar Términos y Política no se puede crear la cuenta |

### Campo de texto: `src/components/__tests__/campo-texto-test.tsx` (6)
Componente `CampoTexto` (F06, F08).
| Prueba | Qué asegura |
|---|---|
| Etiqueta | Se ve la etiqueta y el lector de pantalla encuentra el campo por ella |
| Error | El mensaje de error aparece debajo |
| Varias líneas | Alto para unas 4 líneas, crece hasta un tope y se escribe desde arriba (antes quedaba con la altura de una línea y se cortaba: Redactar, Analizar, Casos, Clientes y Agenda). Control 16 dic: sin el arreglo, falla |
| Campo normal | No muestra el botón del ojo |
| Ojo de la contraseña | Empieza oculta; el ojo la muestra y la vuelve a ocultar, y su etiqueta cambia ("Mostrar"/"Ocultar contraseña") |
| Escribir | Avisa a la pantalla con el texto escrito |

### Casilla: `src/components/__tests__/casilla-test.tsx` (3)
Componente `Casilla` (F08).
| Prueba | Qué asegura |
|---|---|
| Estado inicial | Se anuncia como casilla ("checkbox") sin marcar |
| Marcar y desmarcar | Al tocarla pide el valor contrario; marcada se anuncia como marcada |
| Fila tocable | Tocar el texto también la cambia |

### Medidor (vista): `src/components/__tests__/medidor-contrasena-test.tsx` (3)
Componente `MedidorContrasena` (F08).
| Prueba | Qué asegura |
|---|---|
| Sin contraseña | No muestra ninguna palabra |
| Con contraseña | Muestra el nivel y el lector de pantalla lo lee ("Seguridad de la contraseña: Fuerte") |
| Mientras escribe | Pasa de "Débil" a "Buena" al cambiar la contraseña |

### Pantalla de Registro: `src/features/auth/__tests__/registro-test.tsx` (7)
Pantalla "Crea tu cuenta" (F08, conectada a la API en F09) de punta a punta.
| Prueba | Qué asegura |
|---|---|
| Enviar vacío | Muestra los 4 errores y no avanza |
| Casilla inicial | Términos empieza sin marcar (consentimiento expreso) |
| Sin aceptar Términos | No crea la cuenta aunque lo demás esté bien |
| Medidor | Reacciona a la contraseña escrita |
| Todo correcto | Crea la cuenta y guarda la sesión con el onboarding pendiente |
| Correo ya registrado | Avisa debajo del campo correo (no como aviso general) y no avanza, aunque el backend mande `CORREO_EN_USO` sin `campos` (contrato B03) |
| Volver | La flecha regresa a la pantalla anterior |

### Pantalla de Inicio de sesión: `src/features/auth/__tests__/iniciar-sesion-test.tsx` (5)
Pantalla "Bienvenido de nuevo" (F07, conectada a la API en F09) de punta a punta.
Desde F10 la pantalla no navega: guarda la sesión y la navegación (probada en
`navegacion-test`) lleva a donde corresponde.
| Prueba | Qué asegura |
|---|---|
| Enviar vacío | Pide correo y contraseña y no inicia sesión |
| Cuenta correcta | Con " Demo@Leggal.ai " (espacios y mayúsculas) guarda la sesión con el onboarding hecho |
| Contraseña incorrecta | Muestra el aviso "Correo o contraseña incorrectos." y no entra |
| Reintento | El aviso desaparece al volver a intentar con la cuenta correcta |
| Crear cuenta | El enlace lleva a `/registro` |

### Continuar con Google (pantallas): `src/features/auth/__tests__/google-test.tsx` (7)
F29: el botón Google de "Bienvenido de nuevo" y "Crea tu cuenta" contra la API
simulada, que sigue las reglas de `POST /auth/google` (B32).
| Prueba | Qué asegura |
|---|---|
| Cuenta existente | Entra directo, sin preguntar por los Términos |
| Cuenta nueva, acepta | Pregunta los Términos una vez, crea la cuenta verificada y sin onboarding, y no vuelve a abrir Google |
| Cuenta nueva, cancela | No crea nada ni muestra error |
| "Crea tu cuenta" con la casilla marcada | No vuelve a preguntar por los Términos |
| Cierra el selector | No pasa nada |
| Google no disponible (Expo Go, web) | Muestra el motivo en el aviso |
| Backend rechaza el token | Muestra el mensaje de `GOOGLE_TOKEN_INVALIDO` y no entra |

### Selector de Google: `src/services/__tests__/google-test.ts` (12)
F28: `pedirTokenGoogle` con la librería reemplazada.
| Prueba | Qué asegura |
|---|---|
| Éxito | Configura el ID **web**, cierra la cuenta anterior antes de abrir el selector (para poder elegir otra) y devuelve el idToken |
| Varios toques | Configura una sola vez |
| Cerrar el selector, cancelar, otro en curso | `cancelado`, sin mensaje |
| Sin Google Play, DEVELOPER_ERROR (falta la SHA-1), otra falla | Un mensaje para cada caso |
| Respuesta sin idToken | Error de configuración |
| Sin `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` / en la web | No abre Google y explica por qué |
| Expo Go (sin el módulo nativo) | La app no se cae: avisa que hace falta la build de desarrollo |

### Navegación según la sesión: `src/features/auth/__tests__/navegacion-test.tsx` (18)
`app/_layout.tsx` y `app/index.tsx` reales (F10) con el enrutador de Expo Router
(`renderRouter`); las pantallas son textos con su nombre.
| Prueba | Qué asegura |
|---|---|
| Sin sesión | La app abre en el Splash |
| Tour (F32) | Al terminar el onboarding en este teléfono, primero el Tour y no el Inicio |
| Sesión guardada | Abre directo en Inicio, sin pasar por el Login |
| Onboarding pendiente | Abre en el paso 1/5 |
| Iniciar sesión | Desde el Login lleva sola a Inicio |
| Cuenta nueva | Va al onboarding y, al terminarlo, a Inicio |
| Cerrar sesión | Va a "Bienvenido de nuevo", no al Splash |
| Splash una sola vez | Se ve al abrir sin sesión y no otra vez al salir |
| Salir del 1/5 | Va a "Bienvenido de nuevo", no al Splash |
| Correo sin verificar (2) | Va a "Revisa tu correo" y, al verificarlo, al 1/5; el onboarding no está disponible antes |
| Onboarding hecho sin verificar | No se bloquea: va a Inicio |
| Enlace directo sin sesión | `/inicio` no deja entrar |
| Login con sesión | El Login ya no está disponible |
| Refresh al abrir | Con sesión guardada pregunta una vez al servidor antes de mostrar la app |
| Sesión cerrada en el servidor | Mientras responde sigue el splash (Inicio no se ve ni un instante) y luego abre en el Splash de la app |
| Onboarding hecho en otro dispositivo | El usuario al día del refresh lleva a Inicio, no al paso 1/5 |
| Sin red al abrir | Entra igual con la sesión guardada |

### Acceso rápido de desarrollo: `src/features/auth/__tests__/acceso-rapido-dev-test.tsx` (5)
Botones del Login que solo existen en desarrollo con la API simulada.
| Prueba | Qué asegura |
|---|---|
| Visible | Aparece con `__DEV__` y la API simulada |
| Demo · Empresa | Entra con `demo@leggal.ai` (onboarding hecho, en empresas) |
| Personal · Inicio | Entra con `personal@leggal.ai` (modo Personal): onboarding hecho y solo su espacio personal |
| Cuenta nueva · Onboarding | Entra con `nuevo@leggal.ai` (onboarding pendiente, "Andrea Ruiz") |
| Cuenta nueva otra vez | Aunque ya terminó el onboarding, el botón la deja como recién creada: sin la empresa de antes, con su @usuario y su RUC libres; las demás cuentas no se tocan |

### Cerrar sesión: `src/features/auth/__tests__/cerrar-sesion-test.ts` (3)
`cerrarSesion` (F10), según el contrato B03.
| Prueba | Qué asegura |
|---|---|
| Cierre normal | Llama a `POST /auth/logout` con el token, sin renovarlo antes; borra la sesión y el refresh ya no sirve (`SESION_REVOCADA`) |
| Sin red | La sesión se cierra igual |
| Sin sesión | No llama al servidor |

### Sesión guardada: `src/services/__tests__/sesion-test.ts` (11)
`useSesion` y `useAcceso` (F10).
| Prueba | Qué asegura |
|---|---|
| Guardar | Al iniciar sesión, usuario y tokens quedan en el almacén cifrado |
| Borrar | Al cerrar sesión se borran |
| Recuperar | Al abrir la app se lee la sesión guardada |
| Refresh | Al renovar se guardan los tokens nuevos y el usuario al día que trae la respuesta |
| Acceso invitado | Sin sesión es "invitado" |
| Acceso onboarding | Con sesión y onboarding pendiente es "onboarding" |
| Acceso app | Con sesión y onboarding hecho es "app" |
| Terminar onboarding | Pasa a "app" sin perder la sesión |
| Verificar con la API simulada | Correo sin verificar y onboarding pendiente: primero "verificar" |
| Backend real sin B27 | Sin `EXPO_PUBLIC_VERIFICAR_CORREO` no se queda atrapada en "Revisa tu correo": va al onboarding |
| Cuentas antiguas | Con el onboarding hecho no se bloquea aunque el correo no esté verificado |

### Sesión al abrir la app: `src/services/__tests__/sesion-al-abrir-test.ts` (3)
`useSesionAlDia`: cuánto espera el splash al refresh de la apertura.
| Prueba | Qué asegura |
|---|---|
| Antes de leer la sesión | No pregunta al servidor |
| Respuesta rápida | Queda lista apenas responde el refresh |
| Red lenta | El splash no dura más de `ESPERA_MAX_MS` (3 s) |

### Vencimiento del token: `src/services/api/__tests__/jwt-test.ts` (7)
`leerVencimiento` y `vencePronto` (F10).
| Prueba | Qué asegura |
|---|---|
| Leer exp | Pasa de segundos a milisegundos |
| base64url | Entiende los "-" y "_" de los JWT reales |
| Sin exp / no JWT | Devuelve null |
| Menos de 1 min | Vence pronto |
| Ya vencido | Vence pronto |
| Más de 1 min | No vence pronto |
| No se puede saber | Se usa tal cual |

### Cliente de la API: `src/services/api/__tests__/cliente-test.ts` (35)
`crearClienteApi` (F09), con un transporte falso que registra cada petición.
Sigue el contrato B03 (`docs/api/auth.md`): refresh en `POST /auth/refresh` con
`{ tokenRefresco }` y respuesta de sesión completa.
| Prueba | Qué asegura |
|---|---|
| Petición POST | Arma la URL, manda el cuerpo en JSON y las cabeceras fijas (`X-Dispositivo`) |
| Token | Las rutas privadas llevan `Authorization`; las públicas no |
| GET | No lleva cuerpo ni `Content-Type` |
| Respuesta correcta | Devuelve los datos |
| Respuesta vacía (204) | Devuelve `undefined` sin romperse |
| Error con código | Se convierte en `ErrorApi` con código, campos y mensaje en español propio |
| Código desconocido | Usa el mensaje del servidor |
| Error 500 sin cuerpo | "El servidor tuvo un problema" |
| Sin red | Código `SIN_CONEXION` |
| Sin respuesta a tiempo | Corta la espera y da `TIEMPO_AGOTADO` |
| Espera propia | Una petición puede esperar más que la general (la IA, 75 s); las demás siguen cortando a tiempo |
| Token vencido | Lo renueva una vez con `{ tokenRefresco }` (sin mandar el token viejo), lo guarda y repite la petición |
| Vencidos a la vez | Tres peticiones comparten una sola renovación |
| Renovación rechazada | Cierra la sesión, da `SESION_EXPIRADA` y no repite la petición |
| 401 después de renovar | No entra en un bucle (3 llamadas en total) |
| Sin red al renovar | No cierra la sesión |
| Refresh con 503 o 429 | Conserva la sesión y avisa (`ERROR_INTERNO`, `DEMASIADOS_INTENTOS`): solo un 401 la cierra |
| `SESION_REVOCADA` en una ruta privada | Cierra la sesión sin intentar renovar |
| Refresh trae usuario | Se guarda la respuesta completa (tokens y usuario) |
| 401 en el login | No intenta renovar ("Correo o contraseña incorrectos.") |
| Vence en menos de 1 min (F10) | Lo renueva **antes** de la petición, sin esperar un 401 |
| Le queda tiempo (F10) | No renueva |
| Renovación anticipada rechazada (F10) | Cierra la sesión sin hacer la petición |
| Sin renovar: token por vencer | Lo envía tal cual, sin renovarlo (cerrar sesión) |
| Sin renovar: 401 | No renueva, no repite y no cierra la sesión por su cuenta |
| Al abrir, sin sesión | No pregunta nada al servidor |
| Al abrir, refresh bien | Guarda los tokens nuevos ("renovada") |
| Al abrir, 401 | Cierra la sesión ("cerrada") |
| Al abrir, sin red / 503 / 429 | Conserva la sesión ("pendiente"); se reintenta sola en la próxima petición privada |

### Cabeceras de dispositivo: `src/services/api/__tests__/cabeceras-test.ts` (2)
`cabecerasDeDispositivo` (contrato B03).
| Prueba | Qué asegura |
|---|---|
| Plataforma y versión | `X-Dispositivo: android` y `X-Version-App: 1.0.0` por separado |
| Sin versión | No envía `X-Version-App` |

### Entrada de los bloques: `src/components/__tests__/aparecer-test.ts` (1)
Conserva el orden y todo se ve antes de 0,4 s. Control: con el retraso completo
del diseño, falla.

### Configuración de la API: `src/services/api/__tests__/config-test.ts` (7)
La séptima (21 dic 2026): fuera de desarrollo, la API simulada solo se permite
en Expo Go, nunca en un APK. Control: permitirla en un APK, falla.

`leerConfigApi` (recordatorio de Joel para la F17 en la #37).
| Prueba | Qué asegura |
|---|---|
| Desarrollo sin URL | Usa la API simulada (la app funciona recién clonada) |
| Desarrollo con URL | Backend real, salvo `EXPO_PUBLIC_API_MOCK=true` |
| Publicada sin URL | Falla al arrancar con "Falta EXPO_PUBLIC_API_URL", también si la URL son solo espacios |
| Publicada con simulada | `EXPO_PUBLIC_API_MOCK=true` no se acepta |
| Publicada con http:// | Exige HTTPS: los tokens viajan en cada petición |
| Publicada con HTTPS | Usa el backend real |

### API simulada: `src/services/api/__tests__/mock-test.ts` (31)
### API simulada: `src/services/api/__tests__/mock-test.ts` (30)
`transporteSimulado` (F11). Debe comportarse como el backend según su contrato
(B03, `docs/api/auth.md`).
| Prueba | Qué asegura |
|---|---|
| Login demo | Respuesta de sesión del contrato (`tokenAcceso`, `tokenRefresco`, `venceEn: 900` y el objeto usuario completo), nunca la contraseña |
| Token JWT | El de acceso trae `sub`, `tid` (nulo), `sid` y vence en 15 minutos |
| Contraseña incorrecta | 401 `CREDENCIALES_INVALIDAS` con el formato de error (`campos: null`) |
| Correo sin cuenta | Mismo error que la contraseña incorrecta (no revela qué correos existen) |
| Registro | 201 sin verificar ni onboarding, y luego se puede iniciar sesión con esa cuenta |
| Correo repetido | 409 `CORREO_EN_USO` con `campos: null` |
| Sin aceptar términos | 400 `VALIDACION` señalando `aceptaTerminos` |
| reiniciarMock | Borra las cuentas creadas |
| Refresh | Entrega tokens nuevos de la misma sesión (`sid`) y el usuario |
| Refresh inventado | 401 `REFRESCO_INVALIDO` |
| Refresh reusado | Se toma como robo: 401 `SESION_REVOCADA` y se cierran todas las sesiones de la persona |
| Logout | 204 con `Bearer`; cierra solo esa sesión, la otra sigue |
| Logout repetido / sin token | Idempotente (204); sin token 401 `NO_AUTENTICADO` |
| Me | Usuario y sus espacios (la demo: ACCONS como Administrador, Bufete Andrade como Abogado/a, su espacio personal y una solicitud pendiente) |
| Me con sesión cerrada | 401 `SESION_REVOCADA` |
| Ruta desconocida | 404 que dice qué ruta falta |
| Recargar la app | Un refresh de antes de recargar sirve una vez (el backend real no olvida sesiones); reusarlo da `SESION_REVOCADA` |
| Recargar sin la cuenta | Si la cuenta era del registro (el mock la olvida), `REFRESCO_INVALIDO` |
| Rutas de @usuario sin token o con token falso (F30) | 401: son privadas |
| Disponible / tomado (F30) | `disponible: true` para uno libre y `false` para uno tomado |
| Sugerencias por nombre (F30) | Armadas con el nombre escrito, sin tildes y sin los tomados |
| Un solo nombre (F30) | También sugiere |
| Sin repetidos (F30) | Nunca repite una sugerencia |
| Reglas (F30) | Todas las sugerencias cumplen las reglas del @usuario |
| Sin nombre (F30) | No sugiere nada |
| Cambiar de espacio (B45) | `POST /auth/switch-tenant` a un espacio donde es miembro activo: tokens nuevos con ese `tid`, en la misma sesión, y `/auth/me` lo da como activo |
| El espacio se mantiene | Al renovar el token, el `tid` sigue siendo el elegido |
| Sin acceso | A una empresa con la solicitud pendiente o ajena: 403 `SIN_ACCESO_EMPRESA` y no cambia |
| Datos inválidos | Sin espacio: 400 `VALIDACION`; sin sesión: 401 |

### Errores en formularios: `src/services/api/__tests__/errores-formulario-test.ts` (5)
`aplicarErrorApi` (F09).
| Prueba | Qué asegura |
|---|---|
| Error con campo | Va debajo de ese campo y no hay aviso general |
| Varios campos | Solo enfoca el primero |
| Campo que no existe | Se ignora y pasa a aviso general |
| Sin campos | Se devuelve como aviso general (por ejemplo, sin conexión) |
| Error inesperado | Mensaje genérico |

### Onboarding 1/5: `src/features/onboarding/__tests__/perfil-test.tsx` (25)
Pantalla "¿Cómo te llamamos?" (F30) contra la API simulada, con la cuenta de
prueba `nuevo@leggal.ai`. El avatar (Skia) se reemplaza por sus iniciales.
| Prueba | Qué asegura |
|---|---|
| Inicio | Los dos campos empiezan vacíos y sin sugerencias |
| Sugerencias | Al escribir "Bruno Díaz" aparecen @bruno.diaz, @bdiaz.legal y @brunodiaz |
| Carga esqueleto (3) | Mientras llegan las sugerencias se ve su lugar y luego se cambia por ellas; si el servidor no tiene, se quita; con una letra no aparece |
| Cambio de nombre | Las sugerencias se rehacen con el nombre nuevo |
| Tomados | No sugiere @andrea.ruiz porque está tomado |
| Tocar sugerencia | Llena el @usuario y queda "Disponible" |
| Escrito a mano y tomado | Avisa "Ya está en uso" |
| Iniciales | Siguen al nombre que se escribe ("Bruno Díaz" → "BD") |
| Continuar | Guarda el paso normalizado (`@Andrea.Legal` → `andrea.legal`) y pasa a `/area` |
| Vacío | No avanza y pide los dos datos |
| Continuar enseguida | Con un @usuario tomado, revisa de nuevo y no avanza |
| Formato inválido | Muestra la regla ("No uses dos símbolos seguidos") y no avanza |
| Volver desde 2/5 | Encuentra lo que ya había llenado |
| Flecha del paso 1 | Cierra la sesión (volver = salir de la cuenta nueva) |
| Atrás del teléfono | Hace lo mismo que la flecha y no deja que el sistema cierre la app |
| Foto: opciones | El botón de cámara abre "Tomar foto" y "Elegir de la galería"; sin foto no ofrece quitarla |
| Foto: galería | La foto preparada reemplaza las iniciales, la hoja se cierra y queda en el borrador |
| Foto: no permitida | Un GIF avisa debajo del avatar y no se usa |
| Foto: quitar | "Quitar foto" vuelve a las iniciales |
| Cámara sin permiso | Primero la explicación (no el aviso del sistema); "Permitir cámara" pide el permiso y abre la cámara |
| Cámara: Ahora no | Cierra la explicación sin pedir el permiso ni abrir la cámara |
| Cámara bloqueada | Ofrece "Abrir Ajustes" del teléfono |
| Cámara con permiso | Abre la cámara directo, sin explicación |

### Onboarding 2/5: `src/features/onboarding/__tests__/area-test.tsx` (26)
Pantalla "¿En qué área te desempeñas?" (F30) y `esquemaArea`.
| Prueba | Qué asegura |
|---|---|
| Empieza vacío | Sin rol ni materias, y sin el campo de matrícula |
| Sin rol | No avanza y pide "Elige tu rol" |
| Un solo rol | Elegir otro desmarca el anterior |
| Materias | Se marcan y desmarcan, varias a la vez |
| Matrícula | Aparece solo para Abogado/a |
| Continuar | Guarda rol, materias y matrícula en el borrador y pasa al 3/5 |
| Sin materias | También avanza (son opcionales) |
| Matrícula inválida | Con símbolos raros muestra la regla y no avanza |
| Volver desde 3/5 | Encuentra lo que ya había elegido |
| Aviso de rol | "Elige tu rol" se va apenas elige uno |
| Matrícula oculta | Una matrícula inválida de abogado no bloquea si después cambia de rol |
| Largo de matrícula | El campo no deja escribir más de 30 caracteres |
| Sin el 1/5 | Si la app se recargó (borrador vacío), vuelve al 1/5 |
| Salir hacia atrás | Guarda lo elegido aunque no haya tocado Continuar |
| Salir sin rol | No guarda nada |
| Flecha | Vuelve al paso 1/5 |
| Matrícula de otro rol | Se descarta: solo se guarda para abogados |
| Matrícula vacía | Queda en `null` |
| Matrículas inválidas (5) | Guion solo, sin números, menos de 3, símbolos y más de 30 caracteres |
| Matrículas reales | Se aceptan y se guardan en mayúsculas |
| Orden de materias | Sin repetidas y en el orden de la lista |
| Valores inventados | Rechaza roles o materias que no existen |

### Onboarding 3/5: `src/features/onboarding/__tests__/modo-test.tsx` (11)
Pantalla "¿Cómo vas a trabajar?" (F31).
| Prueba | Qué asegura |
|---|---|
| Empieza vacío | Sin modo elegido; Colaborativo muestra Multiempresa, Trazabilidad y Roles |
| Sin elegir | No avanza y pide "Elige cómo vas a trabajar"; el aviso se va al elegir |
| Uno solo | Elegir otro desmarca el anterior |
| Personal | Se salta el 4/5 y va al 5/5 |
| Colaborativo | Sigue al 4/5 (unirse o crear empresa) |
| Volver desde el siguiente | Encuentra lo que ya había elegido |
| Salir hacia atrás | Guarda lo elegido aunque no haya tocado Continuar |
| Salir sin elegir | No guarda nada |
| Sin el 1/5 | Vuelve al 1/5 |
| Sin el 2/5 | Vuelve al 2/5 |
| Flecha | Vuelve al paso 2/5 |

### Onboarding 5/5: `src/features/onboarding/__tests__/preferencias-test.tsx` (18)
Pantalla "¿Para qué usarás Leggal AI?" (F31) y `esquemaPreferencias`.
| Prueba | Qué asegura |
|---|---|
| Al abrir | Sin usos, canal "Ambos" y notificaciones apagadas |
| Elegir | Varios usos; un solo canal |
| Sin usos | No empieza y pide "Elige al menos un uso" |
| Permiso ya dado | El interruptor se enciende sin preguntar |
| Sin permiso | Primero la explicación; si lo da, se enciende |
| Ahora no | Cierra la explicación y queda apagado |
| Lo niega | Queda apagado |
| Bloqueado | Ofrece abrir los Ajustes y no lo enciende |
| Falla del sistema (2) | Si consultar o pedir el permiso falla, lo explica, cierra la explicación y queda apagado; el onboarding sigue |
| Apagar | No pregunta por el permiso |
| Empezar | Envía todo y el onboarding queda hecho |
| Envío falla | Lo avisa y no pierde lo elegido |
| Salir hacia atrás | Guarda lo elegido |
| Pasos anteriores (2) | Sin el 1/5 vuelve al 1/5; Colaborativo sin empresa ni solicitud vuelve al 4/5 |
| Usos | Sin repetir y en el orden de la lista; rechaza usos o canales inventados |

### Envío del onboarding: `src/features/onboarding/__tests__/envio-test.ts` (14)
`enviarOnboarding` y `necesitaEspacioPersonal` (F31, B34 y B35), contra la API simulada.
| Prueba | Qué asegura |
|---|---|
| ¿Espacio personal? (4) | Sí en Personal y en Colaborativo esperando aprobación; no si creó empresa o ya lo aprobaron |
| Personal | Crea el espacio personal, envía todo, deja el onboarding completo, vacía el borrador y deja el Tour pendiente |
| Si falla, sin Tour | Un envío que falla no marca el Tour |
| Colaborativo pendiente | También recibe su espacio personal |
| Colaborativo con empresa | No recibe espacio personal |
| @usuario tomado | Falla con su mensaje y no pierde el borrador |
| Reintento | No crea un segundo espacio personal |
| Sin pasos | No envía nada |
| Foto del paso 1/5 | Al terminar el 5/5 sube la foto elegida (después de guardar el onboarding) y la cuenta queda con su `fotoUrl`. Control 25 dic: no subirla, fallan 2 |
| Sin foto | No sube nada |
| Foto que no sube | La cuenta igual queda lista (Tour pendiente) y sale el aviso "No se pudo subir tu foto. Súbela desde Editar perfil.". Control 25 dic: dejar pasar el error, falla |

Revisión en el emulador (25 dic): cuenta nueva del acceso rápido, foto de la galería recortada en 1/5, modo Personal, "Empezar" en 5/5 → tour → la foto sale en el avatar de Inicio, y sigue después de cerrar Expo Go a la fuerza y abrirlo.

### Permiso de notificaciones: `src/features/notificaciones/__tests__/permiso-test.ts` (6)
| Prueba | Qué asegura |
|---|---|
| Estados (4) | Dado o provisional de iOS → concedido; negado → preguntar; negado para siempre → bloqueado |
| Android | Crea el canal "avisos" antes de pedir el permiso (Android 13+ lo necesita) |
| iOS | No crea canales y pide alertas, globo y sonido |

### Onboarding 4/5: `src/features/empresas/__tests__/empresa-test.tsx` (21)
Pantalla "Conéctate a tu empresa" (F33), contra la API simulada con sesión real.
| Prueba | Qué asegura |
|---|---|
| Al abrir | Pestaña "Unirme con código"; sin QR, enlace ni aviso de dominio (fuera del plan); Solicitar desactivado |
| Código completo | Con 6 caracteres muestra empresa, verificada, rol y "Requiere aprobación" |
| Pegar | " acc-7k2 " queda ACC7K2 y busca la empresa |
| Código inexistente | Lo avisa y no deja solicitar |
| Código vencido | Pide uno nuevo |
| Borrar un carácter | La empresa desaparece y vuelve a pedir el código completo |
| Solicitar acceso | Envía la solicitud, la guarda y pasa a "Solicitud enviada" |
| Acceso inmediato | Con `DIR-8M3` muestra "Inmediato", queda aprobada y sigue al 5/5 sin preguntar por avisos |
| Ofrecer avisos | Sin permiso, después de enviar ofrece los avisos de la aprobación; con Permitir lo pide y sigue |
| Ahora no | No bloquea: la solicitud sigue enviada y pasa a "Solicitud enviada" |
| Bloqueado o ya dado | No pregunta y pasa directo |
| Solicitud pendiente | Lo avisa y deja verla |
| Pedir otra vez | Avisa que ya hay una solicitud |
| Pestaña Crear | Razón social, RUC, tamaño y el aviso de administrador |
| Crear vacío | Pide cada dato |
| RUC | Solo dígitos, hasta 13 |
| Crear empresa | La crea, guarda la sesión cuyo token trae la empresa y pasa al 5/5 |
| RUC registrado | Se avisa debajo del campo |
| Ya creada | Al volver no la crea otra vez: solo deja continuar |
| Pasos anteriores (2) | Sin el 1/5 vuelve al 1/5; en modo Personal vuelve al 3/5 |


### Otra empresa desde la app: `src/features/empresas/__tests__/otra-empresa-test.tsx` (4)
Pantalla `app/unirme-empresa.tsx`, desde Mis empresas ("Unirme a otra empresa", "Crear empresa") y Elige tu espacio ("+ Registrar nueva empresa"). Son las pestañas del 4/5 (diseño UnirEmpresa) sin la barra de pasos ni el borrador del onboarding; usan las rutas que el backend ya tiene (#38).

| Prueba | Qué asegura |
|---|---|
| Código con aprobación | Envía la solicitud, vuelve atrás con "Enviamos tu solicitud a…" y sigue en su empresa (mismo `tid`); no abre el aviso de notificaciones ni "Solicitud enviada" del onboarding. Control 26 dic: seguir el camino del onboarding, falla |
| Código sin aprobación | Entra a esa empresa (`tid` nuevo), olvida lo guardado de la anterior y vuelve al Inicio con "Ya estás en…". El código se consulta una sola vez: al vaciar la caché se volvía a consultar (se vio en el emulador, "Buscando la empresa…") y eso gasta uno de los 5 intentos por hora. Controles 26 dic: no olvidar la caché, falla; dejar que se vuelva a consultar, falla |
| Crear empresa | Abre en la pestaña pedida, la crea, entra como Administradora y vuelve al Inicio; el borrador del onboarding no se toca. Controles 26 dic: ignorar la pestaña pedida, falla; no avisar a la pantalla, falla |
| Empresa del onboarding | Haber creado una en el onboarding no impide crear otra ("Ya creaste…" es solo del 4/5). Control 26 dic: usar el borrador, falla |

Emulador (26 dic, cuenta demo, tema claro): Mis empresas → "Unirme a otra empresa" → DIR-8M3 muestra Consultora Jurídica Andina → "Solicitar acceso" vuelve al Inicio ya en esa empresa. Elige tu espacio → "+ Registrar nueva empresa" abre en Crear empresa → "Estudio Paz" la crea y entra. En Mis empresas, "Unirme a otra empresa" casi no se veía (variante `vidrio`, letra blanca sobre el fondo claro): pasó a la variante `borde`.
### Solicitud enviada: `src/features/empresas/__tests__/solicitud-test.tsx` (10)
| Prueba | Qué asegura |
|---|---|
| Datos | Empresa, rol y la línea de estado (código validado, revisión en curso, acceso pendiente) |
| Modo personal | Sigue al 5/5 y la solicitud queda pendiente |
| Sin avisos | No dice "Te avisaremos": ofrece Activar y, si lo da, ya lo dice |
| Avisos bloqueados | Ofrece Abrir Ajustes |
| Aprobada | No ofrece activar avisos |
| Cancelar: No | Pide confirmación y con "No" no cancela |
| Cancelar: Sí | La cancela en el servidor, la borra del borrador y vuelve al 4/5; luego se puede volver a pedir |
| Aprobada | Lo muestra, ya no ofrece cancelar y deja continuar |
| Rechazada | Lo muestra y ya no ofrece cancelar |
| Sin solicitud | Vuelve al 4/5 |

### Reglas de empresas: `src/features/empresas/__tests__/esquemas-test.ts` (33)
| Prueba | Qué asegura |
|---|---|
| Código (6) | Mayúsculas, sin guion ni espacios, máximo 6; con guion como lo genera el backend |
| RUC válidos (5) | Sociedad privada, persona natural, pública, otro establecimiento y exterior (30) |
| RUC inválidos (9) | Menos de 13, letras, provincia 00 o 25, tercer dígito 7 u 8, termina en 000, persona natural con cédula inválida |
| Cédula (7) | Acepta cédulas reales del módulo 10; rechaza verificador cambiado, 9 dígitos o letras; a las sociedades no se les aplica |
| Empresa (6) | Acepta datos completos; rechaza sin razón social, solo símbolos, RUC inválido o tamaño faltante o inventado |

### API simulada de empresas: `src/services/api/__tests__/mock-empresas-test.ts` (28)
Según la propuesta de `docs/api/empresas-borrador-frontend.md` (B35 y B39).
| Prueba | Qué asegura |
|---|---|
| Vista previa | Empresa, rol y aprobación sin canjear; acepta minúsculas o sin guion |
| Errores del código | 404 `CODIGO_INVALIDO`, 410 `CODIGO_VENCIDO` y sin sesión 401 |
| Límite | Después de 5 intentos en la hora, 429 `DEMASIADOS_INTENTOS` |
| Canjear | Crea la solicitud en espera con el código con guion y sin datos internos |
| Duplicada | 409 `SOLICITUD_EXISTENTE` |
| Me sin nada (B11) | Sin empresas ni espacio activo |
| Me con espacio personal | Es el activo (`empresaActivaId`) de la sesión que lo creó |
| Me con empresa creada | Aparece como Administrador |
| Me con solicitudes | Pendiente como `en_espera` y aprobada como `activa`, con su rol; rechazadas o canceladas no aparecen (2) |
| Acceso inmediato | `DIR-8M3` crea la solicitud ya aprobada |
| Aprobación simulada | `LEX-4P9` se aprueba sola a los 40 s y no antes; `ACC-7K2` nunca sola |
| Mis solicitudes | Devuelve las de la persona con su estado al día |
| Cancelar | Queda cancelada, es idempotente, 404 si no existe, y se puede volver a pedir |
| Crear empresa | Sesión nueva cuyo token trae el `tid` de la empresa |
| RUC en uso | 409 `RUC_EN_USO` |
| Validación | 400 `VALIDACION` señalando cada campo |
| Espacio personal | `tipo: personal` crea una empresa de un miembro; la segunda vez devuelve la misma (idempotente) |
| Envío del onboarding | Guarda los datos, deja el onboarding completo y toma el @usuario |
| @usuario tomado | 409 `USUARIO_EN_USO` |
| Onboarding incompleto | 400 `VALIDACION` señalando cada campo |

### Foto de perfil: `src/features/perfil/__tests__/foto-test.ts` (17)
`revisarFoto`, `elegirFoto` y el permiso de cámara (onboarding 1/5).
| Prueba | Qué asegura |
|---|---|
| Formatos aceptados | JPG, PNG, WEBP y HEIC (sin importar mayúsculas) |
| Rechazos (6) | GIF, SVG, PDF, video, más de 15 MB y menos de 200 px de lado, cada uno con su mensaje |
| Sin tipo ni peso | No se rechaza ahí: decide la decodificación |
| Galería | Solo imágenes, recorte cuadrado, sin EXIF ni base64 |
| Cámara | Mismas reglas |
| Cancelar | No procesa nada |
| Preparar | Recorta el centro en cuadrado, 512 × 512 y JPEG al 0,8 |
| Rechazada | No llega a procesarse |
| No es imagen | Si no se puede decodificar, se rechaza con su mensaje |
| Permiso (3) | Dado → concedido; negado pero se puede pedir → preguntar; negado para siempre → bloqueado |

### Reglas del @usuario: `src/features/onboarding/__tests__/usuario-test.ts` (7)
`normalizarUsuario` y `esquemaUsuario` (F30). Las sugerencias las arma el servidor.
| Prueba | Qué asegura |
|---|---|
| Normalizar | Quita "@", espacios y tildes; pasa a minúsculas |
| Caracteres válidos | Letras, números, punto y guion bajo |
| Forma guardada | Se guarda normalizado |
| Largo | Entre 3 y 30 |
| Inicio | Debe empezar con letra |
| Otros símbolos | No se admiten ("-", "!") |
| Símbolos seguidos o al final | No se admiten |

### Revisa tu correo: `src/features/auth/__tests__/verificar-correo-test.tsx` (9)
Pantalla F23 contra la API simulada (B27), con una cuenta recién creada.
| Prueba | Qué asegura |
|---|---|
| Al abrir | Dice a qué correo, "Reenviar código en 0:45" y Verificar desactivado |
| Sexto dígito | Verifica solo y la cuenta queda verificada |
| Solo dígitos | Al pegar "12a 3B4-56" queda 123456 |
| Código incorrecto | Lo dice y el aviso se va al corregir |
| Código vencido | Pide uno nuevo |
| Reenviar | Pasados los 45 s, reenvía, avisa y reinicia el contador |
| Cambiar correo | Corrige el correo y envía el código al nuevo |
| Correo de otra cuenta | Se avisa debajo del campo y no cambia nada |
| Atrás | La flecha y el "atrás" del teléfono salen al inicio de sesión |

### ¿Olvidaste tu contraseña?: `src/features/auth/__tests__/recuperar-contrasena-test.tsx` (11)
Pantalla F24 contra la API simulada (B28).
| Prueba | Qué asegura |
|---|---|
| Correo inválido | No envía |
| Paso 2 | Dice a qué correo sin confirmar si tiene cuenta, con el contador |
| Cambiarla | Con código y contraseña nueva: entra la nueva y no la vieja |
| Código incorrecto | Se avisa debajo de las cajas |
| Validación | 6 dígitos y mínimo 8 caracteres |
| Usar otro correo | Vuelve al paso 1 |
| Atrás del teléfono en el paso 2 | Vuelve al paso del correo con lo escrito (no sale de la pantalla) |
| Falla al reenviar | El error se ve en el paso del código |
| Reenviar | Borra los dígitos y el error del código anterior |
| Flecha en el paso 1 | Vuelve al inicio de sesión |
| Iniciar sesión | Al terminar lleva al inicio de sesión |

### Cuenta regresiva: `src/features/auth/__tests__/use-cuenta-regresiva-test.ts` (6)
| Prueba | Qué asegura |
|---|---|
| Baja | Un segundo por segundo y en 0 apaga su intervalo |
| Reiniciar | Vuelve a 45 después de reenviar |
| Formato (4) | 45 → 0:45, 5 → 0:05, 90 → 1:30, 0 → 0:00 |

### API simulada de códigos: `src/services/api/__tests__/mock-codigos-test.ts` (17)
Según `docs/api/codigos-borrador-frontend.md` (B27 y B28).
| Prueba | Qué asegura |
|---|---|
| Correo sin cuenta | `reset` responde igual que un código equivocado (400 CODIGO_INCORRECTO): no revela qué correos existen |
| Igual con o sin cuenta | Sin pedir código (410), después de pedirlo con uno equivocado (400), al sexto intento (429) y vencido (410): la misma respuesta en los dos casos |
| Verificar | Cuenta nueva sin verificar; el código correcto la verifica |
| Incorrecto | 400 `CODIGO_INCORRECTO` con el campo |
| Intentos | Tras 5 fallos, 429 aunque luego acierte |
| Vencido | 410 `CODIGO_EXPIRADO` |
| Idempotente | Verificar dos veces no falla |
| Reenviar | Antes de 45 s 429 `ESPERA_REENVIO`; después, código nuevo que sirve |
| Sin sesión | 401 |
| Cambiar correo | Cambia, envía otro código y se entra con el nuevo |
| Correo tomado o inválido | 409 `CORREO_EN_USO` o 400 |
| Ya verificado | 409 `CORREO_YA_VERIFICADO` |
| Pedir código | 204 exista o no la cuenta (no revela correos) |
| Restablecer | La nueva entra y la vieja no |
| Sesiones | Al cambiarla cierra las sesiones abiertas |
| Errores | Sin código pedido 410, incorrecto 400, contraseña corta 400 |
| Cuenta inexistente | Nunca puede restablecer |

### Inicio: `src/features/inicio/__tests__/inicio-test.tsx` (22)
Pantalla de Inicio (F12, diseño "Main"), contra la API simulada con sesión real.
| Prueba | Qué asegura |
|---|---|
| Saludo | "Hola," y el primer nombre; iniciales en el avatar |
| Cargando | El selector dice "cargando tu espacio" y luego muestra la empresa activa |
| Modo Personal | "Espacio personal" y "Personalizado para ti" |
| Empresa creada | Su empresa y "Personalizado para tu despacho" |
| Solicitud pendiente | Trabaja en su espacio personal, no en la empresa |
| Acceso inmediato | La empresa a la que entró con `DIR-8M3` |
| Selector de espacio | Abre "Elige tu espacio" (F38) |
| Lupa y campana (2) | La lupa abre la búsqueda; la campana dice cuántos avisos hay sin leer ("Notificaciones, 3 sin leer") y abre la bandeja. Antes avisaba que llegaba pronto; que el aviso flotante se va solo ya lo prueba `avisos-test.tsx` |
| Avatar | Lleva a Más |
| Asistente | Se ven las sugerencias, la caja y el micrófono; las sugerencias todavía no se tocan; sin "Continuar chat" (no hay chats reales) |
| Caja de pregunta | Tocarla abre el chat del asistente |
| Micrófono, primera vez | Explica para qué es (diseño PermisoSistema) antes del aviso del sistema; al permitir pide el permiso y abre la voz (`/voz`) |
| Micrófono con permiso | No vuelve a preguntar: abre la voz directo |
| Ahora no | Cierra sin pedir el permiso |
| Negado para siempre (2) | Al negarlo o si ya estaba desactivado, ofrece "Abrir Ajustes" y lo abre |
| Carga al entrar | Una carga tapa el Inicio mientras se arma detrás; cuando terminó la transición y llegó el espacio se desvanece y se quita sola. El contenido sube un poco al aparecer. Va dentro del contenido de pestaña |
| Sugerencias en movimiento (4) | La 1 y la 3 hacia la derecha y la 2 hacia la izquierda; cada ciclo corre exactamente una copia (sin salto). En Jest la animación no corre: se prueba `desplazamiento`. Que en el teléfono se mueva sola se revisa a mano |

### Reanudar sin salto: `src/utils/__tests__/animacion-test.ts` (5)
`tiempoRestante`: al reanudar una animación pausada se termina solo lo que faltaba de la vuelta en curso.
| Prueba | Qué asegura |
|---|---|
| Vueltas (4) | Desde 0 una vuelta entera; a la mitad, media; casi al final, casi nada; pasada una vuelta, solo lo de la actual |
| Otra medida | Sirve para vueltas de 2π (giro de la esfera) |

### Arrastrar las sugerencias: `src/features/inicio/__tests__/sugerencias-test.tsx` (8)
Cada fila de sugerencias del Inicio se mueve sola y se puede arrastrar con el
dedo (F12). El gesto se simula con `fireGestureHandler` de Gesture Handler y el
movimiento se lee con `getAnimatedStyle` de Reanimated.
| Prueba | Qué asegura |
|---|---|
| Sigue al dedo | +50 pt de dedo = +50 pt de fila, vaya sola a la derecha o a la izquierda |
| Más de una vuelta | Arrastrar mucho no deja huecos ni se sale de la franja de una copia |
| Impulso en puntos | Al soltar, la velocidad va en pt/s con el sentido del dedo (en vueltas, Reanimated cortaba el frenado a ~400 pt/s) |
| Sin medir | Antes de conocer el ancho, arrastrar no la mueve |
| Solo en horizontal | Se activa a los 10 pt en horizontal y en vertical cede el scroll a la página |
| En vivo | Con el dedo, la fila 0 y la 1 se mueven lo que se arrastra |
| Soltar despacio | A 300 pt/s sigue deslizándose y frena suave, sin cortarse de golpe |
| Al soltar | Frena y vuelve a moverse sola desde donde quedó (sin saltar) |

### Espacio activo: `src/features/inicio/__tests__/espacio-test.ts` (8)
| Prueba | Qué asegura |
|---|---|
| De la sesión | Usa `empresaActivaId` (el `tid` del token) |
| Token sin empresa | Ninguno: el servidor respondería EMPRESA_NO_ELEGIDA (revisión de la #34) |
| Solicitud en espera | Nunca es el espacio activo |
| Sin nada | Ninguno |
| Qué hacer (4) | Con empresa, nada; una activa, entrar; varias, elegir; ninguna, crear el personal; suspendida en la del token, como sin empresa |

### Después de la transición: `src/components/__tests__/use-tras-transicion-test.tsx` (4) y `despues-de-transicion-test.tsx` (3)
Las esferas y ondas (Skia) se dibujan cuando la pantalla terminó de entrar,
para que la transición no se trabe en celulares de gama baja. En el resto de
pruebas `jest.setup.ts` hace que se dibujen enseguida.
| Prueba | Qué asegura |
|---|---|
| Espera la entrada | No está lista hasta el aviso `transitionEnd` de la pantalla |
| La salida no cuenta | El fin de la transición de salida no la marca lista |
| Respaldo | Sin aviso (primera pantalla, pestañas), igual se dibuja a los 400 ms |
| Limpieza | Al terminar deja de escuchar y apaga su reloj |
| Mientras entra | `DespuesDeTransicion` no dibuja nada |
| Ya entró | Lo dibuja y le pasa la opacidad de aparición, para el fundido dentro del Canvas |
| Sin vista con opacidad | No envuelve el Canvas en una vista con opacidad: en Android un Canvas creado dentro de una vista invisible a veces no se dibujaba (esferas y ondas en blanco) |

### Pausa fuera de foco: `src/components/__tests__/use-en-pausa-test.tsx` (4)
En un Stack las pantallas de atrás siguen montadas (en el 5/5 siguen vivas la
1/5 a la 4/5). Esferas, ondas, anillo, aro del avatar, líneas del 3/5 y ondas
de Solicitud se quedan quietas cuando su pantalla no está al frente. En el
resto de pruebas `jest.setup.ts` las toma como pantalla al frente.
| Prueba | Qué asegura |
|---|---|
| Al frente | Se anima |
| Detrás de otra pantalla | Queda quieta |
| Pausa pedida | Quien la usa (Inicio al cambiar de pestaña) la puede pausar igual |
| Tapada por un modal | Con `PausaDeFondo` activo (Inicio con el permiso del micrófono abierto) queda quieta aunque su pantalla siga al frente |

### Transiciones: `src/components/__tests__/transiciones-test.tsx` (2)
| Prueba | Qué asegura |
|---|---|
| Onboarding | Los pasos 1/5 a 5/5 avanzan y vuelven deslizando de lado (`ios_from_right`) |
| Acceso | Crear cuenta y ¿Olvidaste tu contraseña? deslizan de lado |

### Tarjeta de modo (3/5): `src/components/__tests__/tarjeta-modo-test.tsx` (3)
Elegir Personal o Colaborativo debe verse fluido en gama baja: lo único que
se anima es la opacidad de capas ya dibujadas.
| Prueba | Qué asegura |
|---|---|
| La tarjeta no cambia | Su borde y fondo son los mismos elegida o no (antes saltaban de golpe) |
| Capa de elegida fija | Borde morado, halo y sombra siempre están dibujados; al elegir solo aparecen |
| Check montado | El check ya existe y solo aparece; tocar no monta nada nuevo |

### Carga una sola vez: `src/components/__tests__/carga-entrada-test.tsx` (2)
| Prueba | Qué asegura |
|---|---|
| Sin estar listo | La carga sigue |
| Ya estuvo lista | Sigue lista aunque la pantalla vuelva a cargar (otro espacio): no la tapa otra vez |

### Avisos breves (F25): `src/components/__tests__/avisos-test.tsx` (5)
`avisar()` desde cualquier lado y el anfitrión de la raíz. Se decidió no usar
sonner-native ni react-native-toast-message (ver `services/avisos.ts`).
| Prueba | Qué asegura |
|---|---|
| Desde cualquier lado | Se muestra y se va solo a los 2,2 s |
| Marca | Éxito y error llevan su marca; el informativo no |
| Error | Se queda 3,5 s |
| Uno nuevo | Reemplaza al anterior con su tiempo completo (el reloj viejo no lo quita) |
| Mismo texto | Dos veces seguidas se vuelve a mostrar |

### Estados (F26): `src/components/__tests__/estados-test.tsx` (12)
| Prueba | Qué asegura |
|---|---|
| Conexión (4) | Sin red o wifi sin internet = sin conexión; si aún no se sabe, se intenta |
| Error de red | Sin red y tiempo agotado cuentan como red; un 500 no |
| Consultas y red | Sin red las consultas esperan; al volver siguen solas (NetInfo → TanStack Query) |
| Con datos | Lo ya cargado se sigue viendo aunque se corte la red |
| Cargando con red | La pantalla muestra su propio "cargando" |
| Sin red y sin datos | "Sin conexión" y Reintentar vuelve a pedirlos |
| Tiempo agotado | También es "Sin conexión" |
| Otro error | "Algo salió mal" con su código; "Ir al inicio"; "Reportar problema" abre el correo a soporte con el código |
| Confirmación | Resumen de lo hecho y sus dos acciones |

### Tour (F32): `src/features/tour/__tests__/tour-test.tsx` (4)
| Prueba | Qué asegura |
|---|---|
| Siguiente y Empezar | Las tres diapositivas en orden; Empezar lleva al Inicio y no se vuelve a mostrar |
| Omitir | Lleva al Inicio y no se vuelve a mostrar |
| Atrás del teléfono | Vuelve a la diapositiva anterior; en la primera, omite |
| Escenas | Cada diapositiva con la suya; la misma esfera se achica y luego se va arriba a la derecha |

### Splash: `src/features/auth/__tests__/splash-test.tsx` (2)
| Prueba | Qué asegura |
|---|---|
| Sin esperar | Comenzar lleva a "Bienvenido de nuevo" en menos de 1 s (antes esperaba 2,7 s sin cargar nada) |
| Un solo toque cuenta | Tocar Comenzar varias veces navega una sola vez |

### Espacios: `src/features/espacios/__tests__/espacios-test.ts` (11)
Qué espacios se ven y cómo (F38).
| Prueba | Qué asegura |
|---|---|
| Modo Personal | Solo su espacio personal |
| Modo Empresa | Sus empresas primero y el espacio personal al final |
| Solicitud pendiente | No se puede elegir, pero sí aparece en Mis empresas |
| Estado | En uso, Activa o Solicitud pendiente |
| Descripción | El rol, o "Solo tú · privado" en el personal |
| Iniciales (6) | Sin sufijos legales ni conectores: "ACCONS S.A.S." → AC, "Bufete Andrade & Asociados" → BA |

### Cola de la sesión y empresa en el token (revisión de Joel en la #36)
Contrato B03 (`docs/api/auth.md`, notas del refresh) y revisión de Joel en la #34/#36.
| Prueba | Qué asegura |
|---|---|
| Cambio espera al refresh (`cliente-test`) | `switch-tenant`, `POST /tenants` y el canje esperan al refresh en curso, salen con el token nuevo y el cliente guarda la sesión que traen |
| Refresh espera al cambio (`cliente-test`) | Un refresh que llega durante un cambio lo espera y usa el refresh nuevo, no el revocado (si no, `401 SESION_REVOCADA` cerraría la sesión) |
| Sin sesión en la respuesta (`cliente-test`) | Un canje que espera aprobación no cambia nada |
| Cambiar de espacio revoca el refresh (`mock-test`) | El refresh anterior responde `401 SESION_REVOCADA` sin cerrar las demás sesiones; el nuevo y los de otras sesiones siguen sirviendo |
| Login con la última empresa (`mock-test`) | El login vuelve a la última empresa donde trabajó si sigue activa; la cuenta nueva entra sin empresa |
| Una sola empresa activa (`empresa-en-el-token-test`, 3) | Token sin empresa: entra sola a la única activa con `switch-tenant` |
| Ninguna activa | Crea (o recupera) su espacio personal y entra |
| Con empresa en el token | No hace nada |

### Elige tu espacio: `src/features/espacios/__tests__/elegir-espacio-test.tsx` (7)
Contra la API simulada con sesión real (F38, B45).
| Prueba | Qué asegura |
|---|---|
| Modo Empresa | Sus empresas y su espacio personal, con la que está en uso elegida; la solicitud pendiente no aparece |
| Modo Personal | Solo su espacio personal, con la explicación para trabajar con un equipo |
| Entrar a otra empresa | Token con su `tid`, la caché de la empresa anterior vacía y, **en el instante en que vuelve al Inicio**, `/auth/me` ya trae la empresa nueva |
| No puede entrar | Si `switch-tenant` falla (por ejemplo `SIN_ACCESO_EMPRESA`), vuelve a pedir `/auth/me` y sigue en la empresa en la que estaba (revisión de Joel en la #36) |
| Al espacio personal | También se puede pasar a él |
| La que ya está en uso | Vuelve sin pedir nada al servidor |
| Registrar nueva empresa | Abre "Otra empresa" en la pestaña Crear empresa (antes avisaba que llegaba pronto) |
| Sin red | Sin sus espacios cargados muestra "Sin conexión" (no "Cargando…" para siempre) y deja volver |

### Más y Mis empresas: `src/features/mas/__tests__/mas-test.tsx` (11)
| Prueba | Qué asegura |
|---|---|
| En una empresa | Perfil, "Rol · Empresa", empresa activa y sección Empresa con "Admin" si es Administrador |
| Otro rol | Sin "Admin" |
| Espacio personal | Sin sección Empresa |
| Navegación | "Cambiar" abre Elige tu espacio y "Mis empresas" su pantalla |
| Validación y consumo de IA | "Validación de la IA" abre la bandeja y "Consumo de IA" su panel |
| Notificaciones | Abre la bandeja y muestra cuántas hay sin leer (antes avisaba que llegaba pronto) |
| Abren su pantalla | Editar perfil, Clientes, Ajustes, Seguridad, Privacidad, Ayuda y Términos |
| Cerrar sesión | Pide confirmación: con Cancelar sigue dentro, con Cerrar sesión sale |
| Mis empresas | Todas con su estado y el espacio personal al final |
| "En uso" | Sigue al espacio elegido |
| Unirse o crear | "Unirme a otra empresa" y "Crear empresa" abren "Otra empresa", cada una en su pestaña (antes avisaban que llegaban pronto) |

### Administración: reglas `src/features/administracion/__tests__/reglas-test.ts` (10)
| Prueba | Qué asegura |
|---|---|
| Roles base | Los 5 roles nacen con los niveles de la tabla del backend (docs/api/permisos.md) |
| Aprobar respuestas IA | Bloqueado fuera de Administrador y Abogado/a, también en roles propios |
| Administración y Auditoría | El Administrador no baja de Editar en Administración; Auditoría no tiene Editar |
| Lo que sí puede | "No tienes permiso" lo dice en palabras ("Ver y editar casos", "Usar el asistente IA") |
| Buscar (2) | Por nombre sin tildes ni mayúsculas o por @usuario; se combina con el filtro de rol |
| Textos de solicitudes (2) | "Hace 5 min", "Ayer"; "Código ACC-7K2", "Dominio @accons.ec"; "Todo al día" |

### Manejo global de los 403 (F40): `src/services/__tests__/acceso-test.ts` (6)
| Prueba | Qué asegura |
|---|---|
| Empresa no elegida | Lleva a "Elige tu espacio" |
| Sin acceso a la empresa | Vuelve a pedir /auth/me, avisa y lleva a elegir otra |
| Sin permiso | Una acción abre "No tienes permiso"; una consulta lo deja a su pantalla |
| Cuenta suspendida | Avisa |
| Varias a la vez | Reacciona una sola vez; otros errores no hacen nada |
| Reintentos | Un 4xx no se reintenta (daría lo mismo); la red o un 5xx sí, hasta 2 veces |

### API simulada de administración: `src/services/api/__tests__/mock-administracion-test.ts` (10)
Responde como el guard de Joel (docs/api/permisos.md) y la propuesta
docs/api/administracion-borrador-frontend.md.
| Prueba | Qué asegura |
|---|---|
| Resumen | Datos, contadores y código de invitación de ACCONS |
| Rol sin Administración | 403 SIN_PERMISO en las rutas de administración; sus propios permisos sí |
| Sin empresa | 403 EMPRESA_NO_ELEGIDA |
| Cambiar rol | Se ve en Miembros y en su /auth/me |
| Suspender y quitar | Desaparece de su /auth/me y el guard responde SIN_ACCESO_EMPRESA; devolver el acceso lo arregla |
| Último Administrador | No se puede bajar, suspender ni quitar (409); con otra Administradora sí |
| Aprobar con otro rol | Entra con ese rol; responderla otra vez da 409 |
| Rechazar y aprobar todas | Rechazada no entra; todas suman al equipo y al contador |
| Permisos aplican enseguida | Dar "Ver" en Administración al Abogado/a lo deja ver, pero no cambiar |
| Reglas fijas | 400 PERMISO_BLOQUEADO y no se guarda nada |

### Pantallas de administración: `src/features/administracion/__tests__/pantallas-test.tsx` (10)
| Prueba | Qué asegura |
|---|---|
| Administrar empresa (F35) | Datos, código con Compartir y la cuadrícula con contadores y a dónde lleva (Validación IA abre la bandeja) |
| No tienes permiso (F40) | Con un rol sin Administración: su rol, lo que sí puede y lo que no, y Volver |
| Miembros (F36) | Buscar por nombre, filtrar por rol y abrir el detalle |
| Detalle | Cambiar el rol; suspender pregunta antes; devolver el acceso no pregunta |
| Quitar | Pregunta, avisa y vuelve a la lista |
| Última Administradora | Explica por qué no y su rol no cambia; a sí misma no se suspende ni quita |
| Solicitudes (F37) | Aprobar con otro rol y rechazar; cada tarjeta queda con su sello |
| Aprobar todas | Pregunta y aprueba también la de una persona real (la cuenta nueva) |
| Permisos bloqueados (F39) | Aprobar IA, Administración del Administrador y Editar en Auditoría no se pueden tocar |
| Guardar | Los cambios de varios roles se guardan juntos y avisa |

### Empresa en el token: `src/features/espacios/__tests__/empresa-en-el-token-test.tsx` (3)
Revisión de Joel en la #34: dentro de la app el token siempre trae una empresa.
| Prueba | Qué asegura |
|---|---|
| Una sola activa | Sin empresa en el token, entra sola a esa (`switch-tenant`) |
| Ninguna activa | Crea su espacio personal y entra |
| Con empresa | No hace nada |

### Foto en Editar perfil: `src/features/perfil/__tests__/foto-perfil-test.tsx` (9)
Contrato de Joel (`docs/api/usuarios.md`, #47): `POST /users/me/avatar` (campo "foto", multipart) y `DELETE /users/me/avatar`. El selector y el recorte del sistema son dobles. El flujo (hoja, permiso de cámara, recorte cuadrado sin EXIF) es el mismo del onboarding (`features/perfil/use-foto-perfil.ts`).
| Prueba | Qué asegura |
|---|---|
| Elegir de la galería | Sube la foto ya preparada (no la original), se ve en lugar de las iniciales, queda en la sesión y el servidor la devuelve después. Control 25 dic: no poner al día la consulta del perfil, falla |
| Quitar foto | La borra en el servidor y vuelven las iniciales |
| Servidor la rechaza | 413: "La foto pesa más de 5 MB"; 400 con `campos.foto`: "Elige una foto en JPG, PNG o WEBP". La foto de antes se queda |
| Mientras sube | Rueda sobre el avatar y el botón de cámara desactivado |
| Más | Muestra la foto de la sesión; sin foto, las iniciales |
| Servidor simulado | Acepta JPEG, PNG o WEBP en "foto"; otro tipo u otro campo: 400 `VALIDACION`; sin sesión: 401. Control 25 dic: aceptar cualquier tipo, falla |

### Subir archivos: `src/services/api/__tests__/subida-test.ts` (3)
| Prueba | Qué asegura |
|---|---|
| Cliente | El archivo va aparte (sin cuerpo ni `Content-Type` JSON) y con el token; así pasa por la misma renovación de sesión que el resto. Control 25 dic: no pasar el archivo al transporte, falla |
| Transporte real | Arma un `FormData` con `{ uri, name, type }` en el campo del contrato y usa el `fetch` de React Native (el de `expo/fetch` no entiende esa forma); `fetch` pone el `Content-Type` con su boundary |
| Dirección de la foto | Relativa (almacenamiento local) se cuelga del dominio de la API; absoluta (R2/S3) o local, tal cual |

### Guardar lo último de la API simulada: `src/services/api/__tests__/mock-guardado-test.ts` (6)
Sin servidor (sin `EXPO_PUBLIC_API_URL`, como en el celular con Expo Go) la app usa la API simulada, que vivía solo en memoria: al cerrar la app volvían la voz femenina, la foto de antes y se perdían los casos nuevos, aunque la sesión siguiera abierta. Ahora cada parte del mock registra sus datos (`registrarEstado` en `mock-guardado.ts`) y se escriben juntos en un archivo del teléfono (`almacenArchivo`) 400 ms después del último cambio; al abrir la app la primera petición espera a que se lean. Las sesiones, los códigos y los intentos de canje no se guardan.

| Prueba | Qué asegura |
|---|---|
| Voz y foto | Cambiar la voz y subir una foto, "cerrar y abrir la app": siguen, y el refresco guardado antes sigue sirviendo. Control 25 dic: no registrar los ajustes, fallan 2 |
| Datos de trabajo | Un caso nuevo de ACCONS sigue al abrir la app |
| Otra versión o archivo dañado | Se descarta y quedan los datos iniciales (subir `VERSION_GUARDADO` si cambian los datos iniciales o su forma). Control 25 dic: no revisar la versión, falla |
| Una sola escritura | Tres cambios seguidos escriben el archivo una vez y una consulta (GET) no escribe. Control 25 dic: guardar también en GET y aunque nada cambie, falla |
| Pruebas limpias | En Jest no hay almacén: ninguna otra prueba guarda ni carga nada |
| Map con su propio `toJSON` | En Expo Go algo le da a `Map` un `toJSON` que devuelve `{}` y corre antes que el nuestro: el archivo quedaba vacío y la app se quedaba en "Preparando tu espacio" (visto en el emulador). Se lee el valor original (`this[clave]`). Control 25 dic: usar el valor que llega, falla. Por ese archivo vacío la versión pasó a 2 |

Revisión en el emulador (25 dic): Ajustes → voz Masculina y velocidad Rápida, cerrar Expo Go a la fuerza (`am force-stop`) y abrirlo: siguen Masculina y Rápida.

### Encabezado del Inicio: `src/features/inicio/__tests__/encabezado-inicio-test.tsx` (2)
| Prueba | Qué asegura |
|---|---|
| Celular angosto | Por debajo de 360 dp el chip del espacio muestra solo el nombre del espacio, en una línea: a 320 dp "Leggal AI" se partía en "Leg / gal / AI". El lector de pantalla sigue leyendo "Leggal AI, espacio …". Control 25 dic: sin el modo angosto, falla |
| Celular común | "Leggal AI" y el espacio, cada uno en una línea |

Emulador (25 dic) a 320 dp (densidad 360): el chip dice "ACCON…" en una línea y abre "Elige tu espacio"; a 411 dp sigue igual que antes.

### Mapa del cliente y del caso (grafo)
Pantalla `app/grafo.tsx`, abierta desde "Ver mapa del cliente" (ficha del cliente) y "Ver grafo" (detalle del caso). Contrato de Joel (PR #68, `GET /grafos/red`) con lo que le pedimos en esa PR: tipo `cliente`, `centralTipo` + `centralReferenciaId` y las relaciones `DEL_CLIENTE` y `PERTENECE_A`. Mientras no esté, lo arma la API simulada (`mock-grafos.ts`) con los clientes, casos y documentos de cada empresa. Dibujo propio, sin bibliotecas nuevas: las líneas en un solo `Path` de Skia y las píldoras encima. Arrastrar y pellizcar mueven todo en el hilo de UI.

#### Acomodo: `src/features/grafos/__tests__/acomodo-test.ts` (6)
| Prueba | Qué asegura |
|---|---|
| Sin taparse | Ninguna píldora pisa a otra ni a la esfera central (25 nodos). Control 25 dic: quitar el paso que las separa, falla |
| Anillos | El central en el medio, cada nivel más afuera, todo dentro del lienzo |
| Junto a su caso | Cada documento queda más cerca de su caso que de los otros |
| Sin azar | El mismo grafo sale siempre igual |
| Casos raros | Sin central elige el más conectado; un nodo suelto tiene lugar; vacío no falla |
| Abanico | Con un solo caso, sus documentos quedan en abanico junto a él. Antes se abrían en casi toda la vuelta y en el emulador dos quedaban fuera de la pantalla. Control 25 dic: repartirlos en toda la porción, fallan 2 |

#### Encuadre: `src/features/grafos/__tests__/lienzo-test.ts` (4)
| Prueba | Qué asegura |
|---|---|
| Mide lo dibujado | La escala inicial no cuenta el margen del lienzo (es para arrastrar): el mapa de Pedro Salinas ocupa al menos el 85 % del ancho. Control 25 dic: contar el margen, falla |
| Qué va al medio | Si todo cabe, el centro del mapa; si no cabe, el nodo central. Control 25 dic: siempre el central, falla |
| Límites | Nunca menos de 0,6 (no se leería) ni más de 1 |
| La mira | El botón de la mira vuelve exactamente a como se abrió el mapa (el punto del medio queda en el medio de la pantalla) |

#### API simulada: `src/services/api/__tests__/mock-grafos-test.ts` (6)
| Prueba | Qué asegura |
|---|---|
| Red del cliente | Cliente al centro, sus casos y lo que cuelga de cada caso, con `DEL_CLIENTE` y `PERTENECE_A` |
| Una parte, un nodo | La misma parte en dos documentos es un solo nodo que los une |
| Profundidad, tipos y límite | Recortan la red como en el backend; con `limite` marca `truncado`. Control 25 dic: no filtrar por `tipos`, falla |
| Caso nuevo | Aparece solo en el mapa de su cliente |
| Sin nodo y validación | Un cliente sin nodo da 200 con la red vacía (no 404); un `nodoCentralId` que no existe, 404; parámetros de más, 400 |
| Otra empresa | Otra empresa no ve el mapa de ACCONS |

#### Pantalla: `src/features/grafos/__tests__/grafo-test.tsx` (9)
| Prueba | Qué asegura |
|---|---|
| Mapa del cliente | El cliente al centro, con sus casos y documentos; cuenta nodos y relaciones |
| Tarjeta | Tocar una píldora la elige: la tarjeta dice qué es y con qué se relaciona ("CASO · 4 relaciones", en la misma línea: la etiqueta aparte cortaba el nombre a 320 dp), y "Abrir" lleva a su ficha |
| Filtros | Esconden un tipo sin volver a pedir el mapa. Control 25 dic: que no escondan, falla |
| Centrar aquí y volver | Pide la red alrededor de ese nodo. "Volver al caso" va fijo sobre el mapa (no en la tarjeta), solo cuando hay a dónde volver, y regresa al caso. Antes se llamaba "Volver al inicio", solo salía con el central elegido y no se entendía. Control 25 dic: quitar la píldora, fallan 2 |
| Solo en el grafo | Un nodo sin ficha (una parte, una norma) no tiene "Abrir" y "Preguntar a la IA" lo pregunta por su nombre |
| Vacío | Un cliente sin nada analizado muestra "Todavía no hay mapa" |
| Mira y volver al cliente | Siempre está el botón "Ver todo el mapa" (la mira); desde el mapa del cliente, "Volver al cliente" regresa a él. Control 25 dic: quitar la mira, falla |
| La IA en su fila | "Preguntar a la IA" nunca comparte fila con otro botón: junto a "Centrar aquí" se encimaba (lo vio Anthony en su celular). Control 25 dic: ponerla en la misma fila, falla |
| Tarjeta compacta | En un celular bajo (menos de 760 dp de alto) muestra 1 relación y la descripción en 1 línea; si no, 3 y 2. Control 25 dic: siempre grande, falla |

Skia no corre en Jest: las líneas se revisaron en el emulador.

Emulador (25 dic, modo desarrollo, tema oscuro, inglés, cuenta demo de empresa): Pedro Salinas → "View client map" muestra 5 nodos y 4 relaciones. Dos arreglos salieron de esa revisión:
- Las líneas no se veían: medían 1,6 px con opacidad 0,55 y el mapa se achica hasta 0,6. Ahora miden 2,6 px con opacidad 0,75.
- Dos documentos quedaban fuera de la pantalla: abanico y encuadre (pruebas de arriba).

Tocar el caso resalta sus líneas y muestra la tarjeta. "Center here" pide su red: 11 nodos, 13 relaciones, con partes, cláusulas, normas y riesgos. Al crecer la tarjeta, el mapa ya no se vuelve a encuadrar: se corre lo justo y conserva el zoom.

Emulador (25 dic, tema claro, español): al arrastrar el mapa hasta que no se veía nada, la mira (abajo a la derecha) lo trae de vuelta completo y centrado, con un deslizamiento de 300 ms (al instante con "reducir movimiento"). Tras "Centrar aquí" en Demanda.pdf aparece "Volver al cliente" abajo a la izquierda; al tocarlo vuelve el mapa de Pedro Salinas y la píldora desaparece. La píldora tiene fondo sólido y sombra (con el fondo de vidrio se veía un nodo detrás). En español, con tres botones en la tarjeta, "Centrar aquí" se encimaba con "Preguntar a la IA": ahora la IA va en su propia fila. Con `flexWrap` Yoga medía solo la primera fila y la escondía, así que son dos filas armadas a mano. Es solo visual: se revisó en el emulador.

Emulador (25 dic), recorrido completo del mapa del caso 0142 a 411 dp y a 320 dp (densidad 360, el celular más angosto común):
- Botones de la tarjeta: "Abrir" en un documento (lleva a la ficha), "Preguntar a la IA" en un documento (asistente con Demanda.pdf de contexto) y en una persona (pregunta escrita), "Centrar aquí" en una persona y en un documento.
- Controles del mapa: filtro Documento (apagar y prender), arrastrar lejos y la mira, "Volver al caso" y la flecha del encabezado (vuelve al detalle del caso).
- Lo que se arregló: "Centrar aquí" no parecía botón (variante blanco sobre la tarjeta blanca; ahora variante `borde`, del mismo alto que los demás). A 320 dp la tarjeta ocupaba más de la mitad de la pantalla y cortaba el nombre del nodo. "Centrar aquí" tocaba los bordes del botón: ahora tiene más ancho que "Abrir".
- Sin probar: pellizcar para acercar (adb no hace dos dedos).

### Bandeja de notificaciones: `src/features/notificaciones/__tests__/bandeja-test.tsx` (19)
Pantalla `app/notificaciones.tsx` (diseño Notificaciones), abierta desde la campana del Inicio y desde Más → Notificaciones. El backend todavía no guarda los avisos (solo envía push): el contrato propuesto está en `docs/api/notificaciones-bandeja-borrador-frontend.md` y lo cumple la API simulada (`mock-notificaciones.ts`). Cada bandeja es de una persona en una empresa. El "agrupar por día" de la Bitácora pasó a `features/agenda/esquemas.ts` para usarlo en las dos.

| Prueba | Qué asegura |
|---|---|
| Por día | Avisos agrupados en "Hoy", "Ayer"…; los sin leer llevan el punto y el lector dice "Sin leer."; arriba "3 sin leer" |
| Tocar uno | Se marca leído al instante (sin esperar al servidor), baja la cuenta de la pantalla y de la campana, el servidor lo guarda y lleva a su actividad. Control 25 dic: no marcarlo en la caché, falla |
| Ya leído | Volver a tocarlo no gasta otra petición. Control 25 dic: marcarlo igual, falla |
| Si falla | Si el servidor no lo guarda, se vuelve a pedir la lista y el aviso queda sin leer otra vez. Control 25 dic: no volver a pedir, falla |
| Plazos y Equipo (2) | Cada pestaña pide sus `tipos` al servidor y solo muestra esos. Control 25 dic: no mandar el filtro, fallan 2 |
| Marcar todo | Todo queda leído, dice "Todo leído" y el botón se apaga; el servidor queda en 0 |
| Más de una página | Al llegar al final pide la siguiente con el cursor (de a 30) |
| Vacía | "Todo al día" y el botón apagado |
| Otra empresa | No ve ni cuenta los avisos de ACCONS |
| Aviso de otra empresa | No aparece y marcarlo da 404 |
| Otra persona | En la misma empresa no ve los míos ni yo los suyos; marcar uno ajeno da 404. Control 25 dic: guardar la bandeja solo por empresa, falla |
| Marcar todo en una empresa | No toca los de otra empresa |
| `tenantId` | La empresa sale de la sesión: el parámetro se rechaza con 400 |
| Campana (2) | El Inicio muestra el número en un globito y la campana abre la bandeja; sin avisos sin leer no hay globito. Control 25 dic: no pasar la cantidad, falla |
| Enlaces | Cada `enlace` lleva a su pantalla; uno incompleto o desconocido no navega |
| Tipo nuevo | Un tipo que la app no conoce igual se muestra, con la campana |
| Cuándo | Hoy "Hace 10 min"; otro día solo la hora (el día ya está en la sección) |

Emulador (25 dic, cuenta demo en ACCONS): la campana del Inicio muestra el 3; la bandeja se ve como en el diseño. Tocar "Plazo próximo a vencer" abre "Contestar la demanda" y al volver dice "2 sin leer". La pestaña Plazos deja solo plazos y audiencias. "Marcar todo como leído" deja todo leído y el globito del Inicio desaparece. Se revisó en tema claro y oscuro, a 411 dp y a 320 dp. Lo que se arregló en esa revisión:
- "Marcar todo como leído" junto al título partía "Tus notificaciones" en dos líneas: pasó a una fila bajo las pestañas, junto a "3 sin leer".
- Los leídos se veían casi igual que los sin leer: ahora usan `superficieTenue`, como el blanco al 50 % del diseño.
- El título del diseño ("Notifi" + "caciones") no se puede partir con `TituloDestacado`: el lector decía "Notifi caciones". Quedó "Tus notificaciones", como "Tus ajustes".

Del diseño se dejó fuera, para celulares lentos: la entrada animada de cada fila, el punto que late y la esfera decorativa.

### Hoja de opciones: `src/components/__tests__/hoja-opciones-test.tsx` (3)
| Prueba | Qué asegura |
|---|---|
| Tema de la app | La hoja nativa (@expo/ui) recibe el tema de la app en su `Host`; sin eso seguía el del celular y salía clara con la app en oscuro (visto en el emulador). Control 25 dic: quitar `colorScheme`, falla |
| Cerrada no existe | Su `Host` ocupa toda la pantalla: solo está mientras se ve y lo que dura el cierre (500 ms), para no tapar los toques. Control 25 dic: desmontarla de inmediato, falla |

Emulador (25 dic, modo desarrollo, tema oscuro): Editar perfil → cámara → Elegir de la galería → recorte del sistema → la rueda y luego la foto; Inicio y Más la muestran. Hojas de foto y de cargo en oscuro; al cerrarlas, el campo de nombre responde al toque.

### Seguridad y Editar perfil: `src/features/perfil/__tests__/perfil-test.tsx` (7)
| Prueba | Qué asegura |
|---|---|
| Cerrar otras sesiones (F41) | Pregunta, el otro teléfono queda fuera (401) y este sigue dentro |
| Pronto | Dos pasos y cambiar contraseña avisan que llegan pronto |
| Editar perfil | Arranca con lo guardado y guarda nombre, @usuario (revisando que esté libre), teléfono y materias |
| @usuario tomado | No se guarda; la matrícula solo aparece si el cargo es Abogado/a |
| Teléfono | Opcional, de 7 a 15 dígitos |
| Reglas | Materias en orden, matrícula en mayúsculas y solo para Abogado/a |
| Servidor | La API simulada aplica las mismas reglas (400 con el campo) |

### Bitácora de auditoría: `src/features/auditoria/__tests__/auditoria-test.tsx` (16)
| Prueba | Qué asegura |
|---|---|
| Lista | Quién hizo qué, a quién (con su nombre, no un id), a qué hora y desde qué dispositivo |
| Detalle | Muestra qué cambió (antes → después) y deja ver todo lo de esa persona |
| Filtros | Tipo, fecha y persona se combinan y los aplica el servidor; se ofrece a todas las personas ya vistas |
| Página siguiente | Se pide una sola vez aunque la lista avise dos veces seguidas, y para cuando no hay más |
| Falla la página siguiente | Lo cargado sigue ahí, no insiste sola y deja reintentar |
| Deslizar para actualizar | Pide solo la primera página y trae lo nuevo |
| Sin permiso para ver miembros | La bitácora igual se lee, con "un miembro" y sin ids |
| Sin Auditoría en "ver" | "No tienes permiso" |
| Servidor: otra empresa | No ve la bitácora de ACCONS; el espacio personal responde `ESPACIO_PERSONAL` y una empresa nueva la ve vacía |
| Servidor: cambios | Rechazar, aprobar, cambiar rol, quitar y cambiar permisos dejan su fila; lo que no cambia nada, no |
| Servidor: 400 | Cursor alterado y filtro desconocido |
| Reglas (5) | Reconoce a quien ya no está, lee acciones nuevas, no enseña ids, agrupa por día del teléfono y nombra el dispositivo |

### Permiso "IA con mis documentos": `src/features/cuenta/__tests__/ia-con-documentos-test.tsx` (8)
| Prueba | Qué asegura |
|---|---|
| Documento | Sin "Analizar con IA" ni "Preguntar"; explica por qué y lleva a Privacidad |
| Documento ya analizado | Lo extraído antes se sigue viendo |
| Hoja "Analizar un documento" | No deja subir, sí pegar el texto; ir a Privacidad cierra la hoja |
| Chat sobre un documento | No envía nada, ni la pregunta con la que se abrió; al encenderlo, la envía |
| Se apaga con el chat abierto | Desaparecen los atajos y "Enviar" queda desactivado |
| Chat general | Sigue funcionando: no usa documentos |
| No se pudo comprobar | Se trata como un no y deja reintentar |
| Apagado en otro teléfono | El servidor simulado responde 403, no analiza y la pantalla lo explica |

### Ajustes, Privacidad, Términos y Ayuda: `src/features/cuenta/__tests__/cuenta-test.tsx` (22)
| Prueba | Qué asegura |
|---|---|
| Ajustes guardan | Voz, velocidad, citar y los 3 avisos se guardan en la cuenta al tocarlos |
| Muestra de voz | Al cambiar la voz o la velocidad dice "Hola, soy tu asistente legal. Así sonará cuando te lea una respuesta." con ese tono y ritmo; cada toque corta la muestra anterior y al salir se calla. Control 23 dic: sin callarla al salir, falla |
| Escuchar ejemplo | El motor de voz se enciende al abrir Ajustes (Android lo enciende recién al primer uso y en el celular tardaba en sonar). El botón suena con la voz elegida sin guardar nada, pasa a "Detener" mientras suena y vuelve a "Escuchar" al terminar; el aviso de un ejemplo ya cortado no lo cambia. Control 25 dic: aceptar el aviso de cualquier ejemplo, falla; no marcarlo al tocar, falla; no encender el motor al abrir, falla |
| Toques seguidos | Si el servidor contesta en desorden, la respuesta tardía de un toque anterior no hace retroceder la velocidad. Control 23 dic: copiando toda respuesta, falla |
| Falla al guardar | El interruptor vuelve a como estaba y avisa el error |
| Animaciones reducidas | Es de este teléfono (no viaja al servidor) y `useMovimientoReducido` pasa a quieto en toda la app |
| Sistema | Si el teléfono pide menos movimiento, también cuenta |
| Tema | Solo Claro y Oscuro (sin "Sistema"); empieza en Claro aunque el celular esté en oscuro. Se guarda en el teléfono (no viaja al servidor) y avisa al sistema (`light` / `dark`) para que las alertas y las hojas nativas también cambien. Antes de cambiar pregunta ("¿Cambiar al tema oscuro?"); Cancelar deja todo igual y tocar el que ya está elegido no pregunta. Control 23 dic: sin avisar al sistema, falla; volver a mostrar "Sistema", falla. Control 25 dic: cambiar sin preguntar, falla |
| Idioma | Sigue al celular hasta elegirlo; Español o English (cada uno escrito en su idioma) se guarda en el teléfono, no viaja al servidor, y al volver a montar la pantalla queda en inglés (títulos, opciones de voz y velocidad). También pregunta antes de cambiar. Control 23 dic: dejar un título fijo en español, falla |
| Capa "Aplicando…" | Al aceptar, primero se ve la capa ("Aplicando el tema oscuro") y recién después cambia el tema, detrás de ella; se queda al menos 0,4 s y luego se va; un segundo toque mientras se aplica no hace nada. Control 25 dic: cambiar antes de mostrar la capa, falla; quitarla sin esperar los 0,4 s, falla |
| Servidor (ajustes) | La API simulada rechaza una velocidad fuera de 0 a 4 (400) |
| Consentimientos | Se guardan al tocarlos; solo están los dos que existen (sin "Métricas de uso": la app no recoge métricas) |
| Descargar mis datos | Avisa que el enlace llega al correo |
| Ver política | Abre Términos en la pestaña Privacidad |
| Eliminar (único admin) | Pide escribir ELIMINAR; la única Administradora de una empresa no puede |
| Eliminar (sin empresas) | La cuenta se borra, sale y ya no puede entrar |
| Servidor (eliminar) | Exige la palabra aunque la app la salte (400) |
| Términos | Las dos pestañas cambian el texto; Aceptar vuelve |
| ?pestana=privacidad | Abre directo en Privacidad |
| Ayuda: buscar | Sin importar tildes, por tema, una respuesta abierta a la vez |
| Ayuda: sin resultados | Invita a escribir a soporte |
| Escribir a soporte | Abre el correo; si no hay app, dice a dónde escribir |
| Buscar en la respuesta | La búsqueda mira pregunta y respuesta |

### Casos y Clientes: `src/features/casos/__tests__/casos-clientes-test.tsx` (24)
| Prueba | Qué asegura |
|---|---|
| Tus casos | Lista los de la empresa; busca por "N.º 0138"; filtra Cerrados; abre el detalle |
| Ordenar | "Plazo más cercano" pone primero el que vence antes (el plazo sale de la agenda); al reabrir, la hoja dice "Ordenar casos" y marca con ✓ el orden puesto |
| Nuevo caso y permisos | El botón abre el formulario; con solo "Ver" casos no aparece y el servidor responde 403 |
| Aislamiento | El espacio personal no ve los casos de ACCONS; su lista vacía muestra "Aún no tienes casos" y "Crear primer caso" |
| Filtros sin casos | Ilustración, "Ningún caso coincide", dice qué filtro lo dejó vacío y "Quitar filtros" limpia búsqueda y estado |
| Detalle | Cabecera, resumen, trazabilidad, Ver grafo "pronto", Preguntar a la IA abre el chat del caso, Editar y el enlace al cliente |
| No existe | "Algo salió mal" con `NO_ENCONTRADO` |
| Nuevo caso | Revisa lo obligatorio y crea el N.º 0143 con cliente y responsable; el cliente suma 1 caso |
| Desde el cliente | Llega con el cliente ya elegido |
| Editar estado | Se guarda y queda en la trazabilidad ("Pendiente → Cerrado") |
| Adjuntar al crear | Los archivos esperan en el teléfono (nada se sube antes de guardar); descarta el .exe con su motivo, no duplica el mismo archivo, "Quitar" lo saca; al guardar quedan en el caso N.º 0143 |
| Adjuntar al editar | Solo agregar un documento habilita "Guardar cambios", no manda PATCH del caso y suma "Se agregó …" a la trazabilidad |
| Adjunto que falla | El caso igual se guarda, sube el resto y dice "1 documento no se subió. Súbelo desde el caso." |
| Sin permiso de documentos | Con "Ver" documentos no aparece "Adjuntar documentos" |
| Servidor (casos) | Mismas reglas, cliente y responsable deben existir (400 con los campos) |
| Tus clientes | Personas y empresas por separado; busca por RUC; "Nuevo cliente" en la pestaña elegida |
| Ficha | Datos, WhatsApp y Llamar con las apps del teléfono, contactos y "Nuevo caso para este cliente" |
| Sin el dato | La acción rápida dice qué falta |
| Nuevo cliente | Revisa la cédula, avisa si ya existe (409) y lo crea |
| Empresa | Pide RUC de 13 dígitos y muestra "Contacto principal" |
| Plazos | Hoy, Mañana, En N días, Venció ayer, Venció hace N días |
| Buscar casos | Sin tildes ni "N.º"; orden por número |
| Reglas de cliente | Cédula o RUC según el tipo; correo y teléfono opcionales; contacto solo en empresa |
| WhatsApp y letras | Número con 593; grupos por letra sin tilde |

Controles de "Adjuntar documentos" (cada uno hizo fallar al menos una prueba y
se restauró): no subir al guardar, duplicar el mismo archivo, no habilitar
"Guardar cambios" con solo adjuntos, reescribir el caso sin cambios, cortar en
el primer fallo y mostrar el botón sin permiso de documentos.

### Docs y Agenda: `src/features/documentos/__tests__/docs-agenda-test.tsx` (19)
| Prueba | Qué asegura |
|---|---|
| Tus documentos | Lista, filtra Pendientes, busca "contrato", cambia a Cuadrícula y abre el detalle |
| Sin documentos | Ilustración, "Aún no hay documentos" y "Toca + para subir el primero." |
| Búsqueda sin resultados | "Ningún documento coincide" y "Quitar filtros" limpia búsqueda y estado |
| Subir | Elige el archivo, pregunta a qué caso va y queda en el caso (con su evento en la trazabilidad) |
| Archivo no válido | No sube un .exe ni uno de más de 20 MB, y dice por qué |
| Servidor (subida) | No da URL para otros tipos y no registra un archivo con una clave que no emitió |
| Analizar | Uno sin analizar pasa a "Pendiente de revisión" con sus datos |
| Corregir y aprobar | Guarda lo corregido, lo deja analizado y vinculado al caso |
| Sin Aprobar IA | No aparece "Aprobar y vincular" y el servidor responde 403 |
| Preguntar | Abre el chat con el documento |
| Tu agenda | Lo de hoy, el aviso de vencidos y "Ver" |
| Otro día | Muestra lo de ese día por hora, también en la semana siguiente |
| Día libre | Un día sin nada muestra la ilustración del calendario, "Día libre" y cómo agendar; dos semanas adelante dice "En 2 semanas" y sigue en el mismo día de la semana |
| Ir y volver de semana | Las flechas conservan el día elegido (ida y vuelta queda en el mismo); dice "Esta semana", "Próxima semana" o "Semana pasada"; "Hoy" aparece fuera de hoy y regresa |
| Completar | Marca un paso, la completa y el caso pasa a su siguiente plazo |
| Nueva actividad | Revisa el título y guarda con caso, fecha y recordatorios |
| Servidor (actividades) | Mismas reglas (400 VALIDACION) |
| Reglas de documentos | Tipo por MIME o extensión, tamaño legible, filtro |
| Reglas de agenda | Semana de lunes a domingo, rango ("28 dic – 3 ene 2027" al cruzar de año), semana relativa, mover semanas sin perder el día, vencidos y `porDia` (agrupa una vez, por hora y por día local) |

### Búsqueda: `src/features/busqueda/__tests__/busqueda-test.tsx` (10)
| Prueba | Qué asegura |
|---|---|
| Buscar | Casos, clientes, documentos y actividades a la vez; resalta lo hallado; abre el resultado y lo guarda en Recientes |
| Chips | Dejan un solo grupo |
| Recientes | Sin texto se ven; tocar una la busca |
| Recientes (reglas) | Sin repetir, lo último primero, máximo 5 y se borran al terminar la sesión, aunque se venza o la revoquen |
| Preguntar a la IA | Lleva la búsqueda al chat |
| Sin resultados | Lo dice |
| Pista y 1 letra | Recién abierta explica qué se puede buscar; con 1 letra no pide nada y dice "Escribe al menos 2 letras" |
| Espera al escribir | Una sola petición por palabra (300 ms) |
| Servidor (búsqueda) | Menos de 2 letras es 400; solo busca en lo que su rol puede ver |
| Resaltar | Sin importar tildes ni mayúsculas |

### Consulta por voz: `src/features/asistente/__tests__/voz-test.tsx` (16)
Grabadora (`expo-audio`) y lectura en voz alta (`expo-speech`) son dobles de `jest.setup.ts`; esfera, íconos y ondas (Skia) no se dibujan.
| Prueba | Qué asegura |
|---|---|
| Preguntar por voz | Escucha al abrir; al terminar manda el audio a `/ia/transcribir` (base64, m4a, duración) y el texto a `/ia/consultar`; muestra pregunta, respuesta y advertencia; la lee en voz alta en español; la guarda como tipo `voz`; se puede volver a preguntar. Control 15 dic: sin guardar, falla |
| Voz de Ajustes | Lee la respuesta con la voz y la velocidad elegidas (masculina y muy rápida: tono 0,75 y ritmo 1,4). Control 23 dic: sin pasarlas, falla |
| Grabación muy corta | Menos de medio segundo avisa y no gasta una petición. Control 15 dic: sin el mínimo, falla |
| Botones | Detener calla la respuesta; Cancelar suelta el micrófono y sale; Escribir lleva al chat |
| Salir mientras piensa | La respuesta que llega después no se lee en voz alta (sonaría en otra pantalla). Control 15 dic: sin la guarda, falla |
| Segundo plano | Deja de grabar y de hablar y queda en "Listo" (el aviso del permiso promete que no grabamos en segundo plano). Control 15 dic: sin escuchar AppState, falla |
| Segundo plano mientras se prepara | El arranque pendiente del micrófono ya no graba. Control 15 dic: sin el número de arranque, falla |
| Servidor sin `/ia/transcribir` (404) | Explica que la voz todavía no está lista en vez de un error genérico. Control 15 dic: sin el caso 404, falla |
| Servidor simulado | `/ia/transcribir` valida base64, m4a, hasta un minuto y campos de más (tenantId) |
| Reglas | Nivel del micrófono (dB → 0..1), pregunta partida en dos, texto sin marcas para leer, y ritmo y tono de cada voz y velocidad (sin ajustes, la voz del teléfono tal cual) |
| Esfera mientras escucha o responde | Quieta (sin deformarse) y late con la voz, más fuerte que en los demás estados, donde vuelve a moverse. Control 15 dic: sin dejarla quieta al escuchar o al responder, falla |
| Elegir la voz | Usa una voz instalada en el teléfono (no las "por internet" de Android, que tardan en arrancar) con el acento preferido: español latino, si no cualquiera. Control 25 dic: aceptar voces por internet, falla |
| Idioma en Android | Va como código ("es", "en"): con "es-ES" Android lo descarta y lee con la voz por defecto del celular (en inglés salía la voz en español). En iOS, el idioma de la voz elegida. Control 25 dic: mandar "es-ES" en Android, falla |
| Voz de hombre o de mujer | Masculina y Femenina eligen una voz real de ese género instalada en el teléfono (Google la nombra con un código, p. ej. `es-us-x-esd-local` = hombre; tabla según github.com/readium/speech) y la leen con tono normal. Si el teléfono no tiene una voz de ese género, se usa la que haya con el tono bajado o subido (antes la masculina era una voz de mujer con tono 0,75 y seguía sonando a mujer). Control 25 dic: no filtrar por género, fallan 2 |

### Asistente de IA: `src/features/asistente/__tests__/ia-test.tsx` (24)
Contrato de Joel (`docs/api/ia.md`, #67) contra la API simulada; el archivo del historial es un doble en memoria de `expo-file-system`.
| Prueba | Qué asegura |
|---|---|
| Chat sin contexto | Ideas; la respuesta trae la advertencia legal; se guarda en el teléfono (también en el archivo) con la primera pregunta como título |
| Botones de la barra | Sin texto solo está el micrófono; al escribir aparece enviar junto a él (solo espacios no cuenta). Control 15 dic: con enviar siempre visible, falla |
| Chat desde un caso | Manda los datos del caso en `contexto`; desde la segunda pregunta, el `historial` con roles `usuario`/`asistente` |
| Chat desde un documento | Lo muestra arriba, manda sus datos y envía `?pregunta` una sola vez; queda de tipo documento |
| Retomar | Una conversación guardada sigue con su historial |
| Error al enviar | Lo escrito vuelve a la caja y no se guarda nada |
| Micrófono y herramientas | Con permiso abre la voz (`/voz`); abre Redactar (con el caso). "Analizar un documento" (herramienta y clip) abre una hoja encima del chat, sin cambiar de pantalla; "Pegar el texto" la cierra y abre Analizar. Control 16 dic: abriendo otra pantalla, falla |
| Tus conversaciones | Hoy / Esta semana / Antes, filtro Redacciones, búsqueda sin tildes; cada una abre en el chat o en Redactar |
| Separado y borrado | Vacío lo dice; no se ven las de otra empresa; cerrar sesión las borra (también del archivo) |
| Redactar: formulario | Sin tipo ni instrucciones no gasta una petición; jurisdicción y partes van en "Más datos (opcional)", cerrado y con su resumen; el borrador resalta los [MARCADORES], muestra notas y el aviso; las filas vacías no viajan |
| Redactar: "Otro" | Muestra "¿Cuál?" para escribir el tipo, viaja lo escrito y se conserva al volver; elegir una plantilla lo esconde. Control 16 dic: sin esconderlo, falla |
| Redactar: desde un caso | Llena las partes con el caso y abre solo "Más datos" para que se vean (control 16 dic: sin abrirse solo, falla); "Más formal" agrega la indicación; editar, exportar (compartir) y retomar desde el historial con lo editado |
| Analizar: subir un archivo | Desde la hoja del chat, sube sin caso por el módulo Documentos, lo analiza y abre el documento ya en "pendiente". Control 16 dic: sin analizar al subir, falla |
| Analizar: sin permiso para subir | "Subir un archivo" desactivado con la explicación; pegar el texto sí se puede. Control 16 dic: sin revisar el permiso, falla |
| Analizar: pegar el texto | Sin texto no gasta una petición; resumen, partes, riesgo alto, advertencia; "Agendar" abre Nueva actividad con fecha y título; "Analizar otro" |
| Servidor: validación | Vacíos, largos, `tenantId` en el cuerpo y historial mal formado → 400 con `campos`; más de 20 datos o 50 000 caracteres → 400 |
| Servidor: respuestas | Igual a la misma entrada, nunca repite lo recibido, siempre con advertencia; sin "editar" en Asistente IA → 403 |
| Espera de la IA | Las peticiones de IA esperan 75 s |
| Contexto | Sin caso ni documento no se manda; con caso, sus datos; nunca pasa de 20 000 caracteres |
| Historial que viaja | Los últimos 20, con los roles del contrato, recortados a 4 000 |
| Tope del teléfono | 50 conversaciones de 100 mensajes; lo más nuevo primero |
| Reglas | Título, marcadores, fechas agendables y los formularios (qué viaja) |
| Cuándo | Hoy, Esta semana (día corto) y Antes (fecha) |
| Agrupar | Filtra por tipo y texto sin tildes, lo más nuevo primero, sin grupos vacíos |

### Validación y consumo de IA: `src/features/revision/__tests__/revision-test.tsx` (17)
Bandeja contra la propuesta `docs/api/revision-ia-borrador-frontend.md` (Joel aún no tiene las rutas) y consumo contra `docs/api/ia.md` (#67), ambos en la API simulada.
| Prueba | Qué asegura |
|---|---|
| Pendientes | Escritos y documentos analizados juntos, lo que más espera primero, con el contador; los documentos sin analizar no entran |
| Aprobar | Envía `{ decision: 'aprobar' }`; baja el contador y pasa a Aprobadas con "Aprobado por …" |
| Corregir | Abre el texto completo en una hoja; "Guardar corrección" solo se activa si cambió; queda en Corregidas. Control 16 dic: dejando guardar sin cambios, falla |
| Rechazar | Pide el motivo (sin espacios de los extremos); Corregidas también muestra las rechazadas con su motivo. Control 16 dic: sin recortar el motivo, falla |
| Documento | "Revisar datos" abre el documento (se aprueba allí, con su flujo de siempre) |
| Documento aprobado | Sale de pendientes: "aprobada", o "corregida" si se cambió un dato |
| Solo ver | Con Aprobar IA en "ver" ve la bandeja pero sin botones para decidir. Control 16 dic: dejando decidir a cualquiera, falla |
| Sin Aprobar IA | "No tienes permiso" |
| Otra empresa | No ve los escritos ni los documentos de ACCONS y no puede decidirlos (404). Control 16 dic: leyendo siempre ACCONS, falla |
| Servidor | Motivo y texto obligatorios, 409 si ya se decidió o si es un documento, `tenantId` en el cuerpo → 400 |
| Redactar → Enviar a revisión | Manda el borrador, sus notas y el caso; queda pendiente en la bandeja y el botón pasa a "Enviado a revisión". Control 16 dic: sin mandar el caso, falla |
| Consumo: totales | Cada consulta suma; el panel muestra el mes, el total con miles y el porcentaje por operación. Control 16 dic: sin anotar la consulta, falla |
| Consumo sin Administración | "No tienes permiso" |
| Consumo de otra empresa | Lo usado en otra empresa no cuenta en ACCONS |
| Consumo: reglas | Mes en hora de Ecuador (el 31 de diciembre a las 22:00 sigue siendo diciembre), nombre del mes y miles con punto. Control 16 dic: con el mes en UTC, falla |
| Consumo en cero | Lo dice en vez de mostrar barras vacías |
| Reglas de la bandeja | Contador, sellos y "N datos por completar" |

### Cambio de cuenta: `src/services/__tests__/cambio-de-cuenta-test.tsx` (4)
| Prueba | Qué asegura |
|---|---|
| Demo → Personal | Con la misma caché, después de cerrar sesión y entrar como Personal, Casos y Docs salen vacíos (no los de la demo) |
| Cuándo se vacía | Al cerrar sesión y al entrar con otra cuenta; renovar el token de la misma persona no la vacía |
| Búsquedas y chats | Se borran con cualquier salida (vencida, revocada o cuenta eliminada), no solo con "Cerrar sesión"; renovar no los borra. Lo pidió Joel en la #73. Control 16 dic: sin borrarlos en `vaciarAlCambiarDeCuenta`, fallan 3 pruebas |
| Sesión vencida mientras se leen | Si la sesión termina antes de que el teléfono acabe de leer los chats y las búsquedas, se borran al terminar la lectura (si no, la lectura los traía de vuelta). Lo notó Joel al aprobar la #73. Control 16 dic: borrando sin esperar la lectura, falla |

### Hoja inferior: `src/components/__tests__/hoja-inferior-test.tsx` (2)
| Prueba | Qué asegura |
|---|---|
| Con botones del teléfono | La última opción queda por encima de esos botones y con aire. El Modal mide los botones con su propio medidor: en Android es otra ventana y el de la pantalla de atrás llegaba en 0 (Anthony vio tapada "Pegar o escribir el texto"). Control 16 dic: con el margen anterior, fallan las 2 |
| Con gestos (sin botones) | Tampoco queda pegada al borde |

### Skia sin parpadeo: `src/components/__tests__/skia-sin-parpadeo-test.tsx` (2)
Jest no dibuja Skia: se reemplaza por uno falso que guarda lo que recibe cada Canvas.
| Prueba | Qué asegura |
|---|---|
| Íconos | No abren ningún lienzo de Skia (tampoco el de Google): son SVG desde el 21 dic 2026 |
| Ilustraciones de estado vacío | Las tres (carpeta, agenda, documentos) piden `androidWarmup` |

### Esfera como imagen: `src/components/__tests__/esfera-test.tsx` (4)
Jest no dibuja Skia: se reemplaza por uno falso que cuenta los dibujos.
| Prueba | Qué asegura |
|---|---|
| Imagen pintada | La esfera se muestra como imagen (PNG) y no queda ningún Canvas de Skia en pantalla; la imagen de Skia se suelta enseguida |
| Una sola vez | Varias esferas del mismo tamaño y tono se pintan una vez (tres esferas, dos tonos: dos dibujos) |
| Si Skia falla | No hay esfera, la pantalla sigue y la próxima vez se reintenta |
| En pausa | La respiración queda en `paused` |

### Fila de filtros: `src/features/administracion/__tests__/fila-filtros-test.tsx` (1)
| Prueba | Qué asegura |
|---|---|
| No se encoge | `flexGrow: 0` y `flexShrink: 0`: los filtros no salen cortados por abajo cuando la lista de abajo ocupa todo el alto |

### Tema claro y oscuro: `src/theme/__tests__/tema-test.ts` (7)
| Prueba | Qué asegura |
|---|---|
| Cambiar de tema | Cambia colores, degradados y estilos de texto; los objetos anidados (`colors.tonos.violeta`) son los mismos, así lo guardado fuera de un componente ve el color nuevo; al volver a Claro queda idéntico. Control 23 dic: reemplazar los objetos en vez de cambiarlos adentro, falla; no recolorear la tipografía, falla |
| Paletas completas | Claro y Oscuro tienen exactamente los mismos colores |
| Tema guardado | Un valor viejo o desconocido ("sistema" de una versión anterior) se lee como Claro. Control 23 dic: aceptar cualquier valor, falla |
| Guardia | Ningún archivo de `src` lee `colors.x` o `gradients.x` fuera de una función (se quedaría con el color de al abrir la app). Solo valen objetos o un `get`. Control 23 dic: una constante `colors.texto` en un componente, falla |
| Estilos congelados en desarrollo | En Expo Go (desarrollo) React Native congela el `style` de cada vista al dibujarla: al pasar a oscuro, cambiar el color de `type.x` y `destacado` lanzaba un error y los textos quedaban con la tinta del tema claro (visto en el celular en Más e Inicio; en la app publicada no pasa). La prueba los congela igual que React Native y cambia de tema. Control 25 dic: sin `vivo()` en la tipografía, fallan 2 ("has been frozen"); un `get` sin `vivo()`, falla |
| Guardia: `vivo()` | Toda constante del módulo con un `get` de color va en `vivo(...)` (la sella, y React Native no congela lo sellado) y ninguna copia `type.x` al cargar el archivo (Redactar copiaba `type.cuerpo`). Control 25 dic: quitar `vivo` de los botones y copiar `type.cuerpo` en Redactar, falla |
| Raíz sin volver a montar | Lo que `app/_layout.tsx` dibuja sin `key` (la capa "Aplicando…") y usa colores lleva `'use no memo'`: si no, el compilador de React guarda los colores de la primera vez (en el emulador, la capa salía clara en oscuro). Jest no corre el compilador, por eso se revisa el código. Control 25 dic: quitar `'use no memo'`, falla |

Revisión en el emulador (25 dic), con el tema oscuro elegido desde Ajustes: 33 rutas por enlace directo más inicio de sesión, crear cuenta, recuperar contraseña, onboarding 1/5 a 5/5, tour, voz, chat y hojas de Inicio. Solo fallaban dos textos sobre la tarjeta oscura de Consumo de IA y de Administrar empresa: usaban `colors.apagado` (en oscuro #3D3766, casi igual al fondo #3A3366). Ahora usan `colors.sobreOscuroSuave`.

### Idioma: `src/services/__tests__/idioma-test.ts` (14)
| Prueba | Qué asegura |
|---|---|
| Sigue al celular | Inglés si el celular está en inglés; cualquier otro idioma (o ninguno), español. Control 23 dic: no leer el idioma del celular, falla |
| Idioma guardado | Solo cuentan `es` y `en`; otro valor es "no eligió" y se sigue al celular |
| Cambiar de idioma | Al activar el inglés, `t` devuelve la traducción; al volver, el español. Control 23 dic: activar siempre el catálogo en español, falla |
| Catálogo completo | Ningún texto de `src/locales/en/messages.po` queda sin traducir (`npm run idiomas`). Control 23 dic: borrar una traducción, falla |
| Calendario | Meses, días e iniciales de la semana (`utils/calendario.ts`) en el idioma activo. Control 23 dic: dejarlo fijo en español, falla |
| Historial | "Esta semana" se decide por los días, no comparando el texto (que en inglés es otro). Control 23 dic: comparar con `'Esta semana'`, falla |
| Fuera de un componente | Errores de la API, mensajes de los formularios (zod con `error: () => t`) y constantes con `get` salen en inglés al cambiar. Control 23 dic: error con el texto original, falla; mensaje de zod fijo, falla |
| Guardia: `t` al cargar | Ningún `t` se lee fuera de una función o un `get`. Control 23 dic: una constante con `t` en un archivo, falla |
| Guardia: sin `plural` | Nadie importa `plural` de Lingui: usa `Intl.PluralRules`, que el Hermes de Expo Go no trae, y la pantalla se cae ("undefined cannot be used as a constructor", visto en Casos). Control 23 dic: importarlo, falla |
| Palabra suelta | En un `? :` con un t`...` de un lado, el otro también va traducido (se veía "I'm listening, pregunta" en la pantalla de voz; también "peticiones", "pendientes", "activo/suspendido"). Control 25 dic: devolver 'pregunta' sin traducir, falla |
| Guardia: textos fijos | Los textos que se ven (`destacado`, `titulo`, `placeholder`, `accessibilityLabel`…) no se escriben como texto fijo en español: en inglés quedaban palabras como "agenda", "espacio" o "conectado" en los títulos. Control 25 dic: devolver el `destacado` de Casos a texto fijo, falla |
| Activar al elegir | Elegir inglés en Ajustes (o leer el idioma guardado al abrir la app) lo activa en ese momento, no mientras se dibuja la raíz. Al activarlo dibujando, Lingui actualizaba su proveedor en medio del dibujo y Expo Go mostraba "Cannot update a component while rendering a different component" al pasar a inglés. Control 25 dic: no activarlo al cambiar la preferencia, fallan 2 |
| Guardia: la raíz no activa el idioma | `app/_layout.tsx` no llama a `aplicarIdioma`, `loadAndActivate` ni `i18n.activate`. Control 25 dic: volver a llamarlo al dibujar, falla. En el emulador (25 dic): Español → English sin errores en Metro |

Las pruebas leen la app en español: `jest.setup.ts` simula un celular en español y activa el idioma. Lingui 6 solo publica ESM: Jest lo transforma (`transform` de `.mjs` y `transformIgnorePatterns` con `@lingui` y `@messageformat` en `package.json`).

### Texto: `src/utils/__tests__/texto-test.ts` (13)