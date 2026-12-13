# Registro de dependencias

> Regla: cada paquete, herramienta o plugin nuevo se anota aquí en el mismo PR
> que lo instala. Versión exacta, sin ^ ni ~. Las herramientas del sistema
> (Node, Git, Docker, WSL, VS Code) están en docs/procesos/entorno.md.

## Herramientas globales de npm (se instalan con `npm install -g`)
| Fecha | Paquete | Versión | Para qué | Quién |
|---|---|---|---|---|
| 2026-11-08 | @anthropic-ai/claude-code | 2.1.319 | Claude Code: desarrollo con IA en la terminal | Tony |
| 2026-11-08 | eas-cli | 27.5.0 | Compilar la app en la nube y subirla a Google Play | Tony |

## Plugins de Claude Code
| Fecha | Plugin | Catálogo | Para qué | Quién |
|---|---|---|---|---|
| 2026-11-08 | expo | anthropic-plugin-directory | Skills oficiales de Expo y EAS | Tony |

## Frontend (frontend/)
| Fecha | Paquete | Versión | Para qué | Quién |
|---|---|---|---|---|
| 2026-11-14 | @expo-google-fonts/instrument-serif | 0.4.1 | Fuente Instrument Serif cursiva del diseño (F05) | Tony |
| 2026-11-14 | @expo-google-fonts/plus-jakarta-sans | 0.4.2 | Fuente Plus Jakarta Sans del diseño (F05) | Tony |
| 2026-11-14 | @shopify/react-native-skia | 2.14.0 | Dibujar las esferas animadas e íconos del diseño (F06) | Tony |
| 2026-11-14 | @expo/ui | 58.0.28 | Componentes nativos (SwiftUI/Compose); peer opcional de expo-router | Tony |
| 2026-12-13 | @hookform/resolvers | 7.0.9 | Conecta los esquemas de Zod con React Hook Form (F04) | Dependabot (#43) |
| 2026-12-13 | @tanstack/react-query | 5.108.4 | Peticiones a la API con caché y reintentos (F04) | Dependabot (#43) |
| 2026-11-14 | @types/react | 19.3.0 | Tipos de React para TypeScript | Tony |
| 2026-11-14 | expo | 58.0.25 | SDK de Expo | Tony |
| 2026-11-28 | @react-native-community/netinfo | 12.0.1 | Saber si hay red: pantalla "Sin conexión" y que las consultas esperen sin red y sigan solas al volver (F26) | Tony |
| 2026-11-28 | expo-audio | 58.0.12 | Pedir el permiso de micrófono al tocar el micrófono del Inicio (la voz llega después). Sin reproducción en segundo plano: no agrega permisos de servicio en primer plano que Play pide justificar | Tony |
| 2026-11-14 | expo-constants | 58.0.16 | Datos de configuración de la app | Tony |
| 2026-11-14 | expo-font | 58.0.12 | Cargar las fuentes del diseño | Tony |
| 2026-11-14 | expo-image | 58.0.18 | Imágenes con caché | Tony |
| 2026-11-21 | expo-image-manipulator | 58.0.16 | Recortar, comprimir y quitar metadatos (EXIF/GPS) de la foto de perfil (F09) | Tony |
| 2026-11-21 | expo-image-picker | 58.0.10 | Elegir la foto de perfil de la galería o tomarla con la cámara (F09) | Tony |
| 2026-11-21 | expo-notifications | 58.1.9 | Pedir permiso de avisos y avisar cuando aprueban la solicitud a una empresa (F33) | Tony |
| 2026-12-08 | @react-native-google-signin/google-signin | 17.0.0 | Selector de cuentas de Google en Android para "Continuar con Google" (F28). Solo en una build de desarrollo o de la tienda, no en Expo Go | Joel |
| 2026-12-08 | expo-dev-client | 58.0.21 | Build de desarrollo, necesaria para Google (F28). Se eligió la 58.0.21 y no la 58.0.22 porque esa tenía menos de dos semanas publicada | Joel |
| 2026-11-14 | expo-linking | 58.0.17 | Enlaces profundos (lo usa expo-router) | Tony |
| 2026-11-14 | expo-router | 58.0.31 | Navegación por archivos | Tony |
| 2026-11-14 | expo-secure-store | 58.0.3 | Guardar tokens de sesión cifrados (F04) | Tony |
| 2026-11-14 | expo-splash-screen | 58.0.14 | Pantalla de carga nativa | Tony |
| 2026-11-14 | expo-status-bar | 58.0.5 | Barra de estado | Tony |
| 2026-11-14 | expo-symbols | 58.0.5 | Íconos SF Symbols en las pestañas | Tony |
| 2026-11-14 | expo-system-ui | 58.0.7 | Color de fondo del sistema | Tony |
| 2026-11-14 | react | 19.3.0 | Librería de interfaz | Tony |
| 2026-11-14 | react-dom | 19.3.0 | React para la versión web | Tony |
| 2026-11-14 | react-hook-form | 7.92.0 | Manejo de formularios (F04) | Tony |
| 2026-11-14 | react-native | 0.88.1 | Base de la app móvil | Tony |
| 2026-11-14 | react-native-gesture-handler | 3.3.0 | Gestos nativos | Tony |
| 2026-11-14 | react-native-reanimated | 4.7.1 | Animaciones en el hilo de UI | Tony |
| 2026-11-14 | react-native-safe-area-context | 5.11.1 | Márgenes seguros (notch, barra) | Tony |
| 2026-11-14 | react-native-screens | 4.30.1 | Pantallas nativas para la navegación | Tony |
| 2026-11-14 | react-native-web | 0.21.4 | Ejecutar la app en web | Tony |
| 2026-11-14 | react-native-worklets | 0.13.0 | Requerido por Reanimated | Tony |
| 2026-11-14 | typescript | 6.0.3 | Tipado estático | Tony |
| 2026-11-14 | zod | 4.6.7 | Validación de datos y formularios (F04) | Tony |
| 2026-11-14 | zustand | 5.1.0 | Estado global (sesión) (F04) | Tony |

Solo para desarrollo (`devDependencies`, no van dentro de la app):
| Fecha | Paquete | Versión | Para qué | Quién |
|---|---|---|---|---|
| 2026-11-15 | @testing-library/react-native | 14.1.0 | Probar componentes como los usa una persona: tocar, escribir, leer (F13) | Tony |
| 2026-11-15 | @types/jest | 30.0.0 | Tipos de TypeScript para las pruebas (F13) | Tony |
| 2026-11-15 | eslint | 9.39.5 | Revisar estilo y errores comunes del código (F13) | Tony |
| 2026-11-15 | eslint-config-expo | 58.0.4 | Reglas de ESLint recomendadas por Expo (F13) | Tony |
| 2026-11-15 | jest | 30.5.2 | Correr las pruebas automáticas; jest-expo 58 exige Jest 30 (F13) | Tony |
| 2026-12-13 | jest-expo | 58.0.16 | Configuración de Jest para Expo y React Native (F13) | Dependabot (#43) |
| 2026-12-02 | expo-document-picker | 58.0.5 | Elegir un archivo del teléfono (PDF, Word o foto) para subirlo a Docs, a un caso o para analizarlo con la IA. Abre el selector del sistema; no pide permisos | Tony |
| 2026-12-21 | react-native-svg | 15.16.0 | Dibujar los íconos sin abrir un lienzo de Skia por cada uno (Inicio abría 31), que frenaba la app en Android. También servirá para el grafo. Es la versión que trae Expo Go del SDK 58 | Tony |
| 2026-12-15 | expo-file-system | 58.0.13 | Guardar en el teléfono el historial del asistente de IA (el servidor no guarda las consultas y el almacén seguro tiene un límite de ~2 KB por valor). Ya venía con `expo`; ahora se importa directo | Tony |
| 2026-12-15 | expo-speech | 58.0.4 | Leer en voz alta la respuesta del asistente en la consulta por voz. Usa la voz del propio teléfono: sin servidor ni costo, y funciona en Expo Go | Tony |
| 2026-12-23 | @lingui/core | 6.13.0 | Traducir la app (español e inglés): guarda los textos de cada idioma y elige el activo | Tony |
| 2026-12-23 | @lingui/react | 6.13.0 | Lo mismo en React: los textos cambian al cambiar de idioma en Ajustes | Tony |
| 2026-12-23 | expo-localization | 58.0.5 | Saber el idioma del celular para abrir la app en ese idioma la primera vez. Es de Expo. En Expo Go no se ve el cambio (Expo Go vuelve a poner su estilo); en la APK sí | Tony |
| 2026-12-23 | @lingui/format-po (desarrollo) | 6.13.0 | Formato de los archivos de traducción (`.po`) sin números de línea, para que mover código no los cambie. Ya venía con `@lingui/cli`; se declara para no depender de algo indirecto | Tony |
| 2026-12-23 | @lingui/cli (desarrollo) | 6.13.0 | Junta todos los textos de la app en un archivo para traducirlos al inglés (`lingui extract`). Solo en la computadora; su dependencia `@parcel/watcher` no corre su script de instalación (solo sirve para el modo "watch", que no usamos) | Tony |
| 2026-12-23 | @lingui/babel-plugin-lingui-macro (desarrollo) | 6.13.0 | Permite escribir los textos en español tal cual (`` t`Guardar` ``) sin inventar claves | Tony |
| 2026-12-23 | expo-navigation-bar | 58.0.4 | Poner claros los íconos de la barra de botones de Android (atrás, inicio) en el tema oscuro. Es de Expo y funciona en Expo Go | Tony |

Quitados en F04 (solo los usaba el ejemplo de la plantilla): expo-device, expo-glass-effect, expo-web-browser.

### Transitivas actualizadas por seguridad (solo `frontend/package-lock.json`)
No son dependencias directas: se suben en el lock para cerrar avisos de
`npm audit --omit=dev --audit-level=high` (lo que corre el CI).

| Fecha | Paquete | Versión | Lo trae | Por qué | Quién |
|---|---|---|---|---|---|
| 2026-12-29 | cross-spawn | 7.1.2 | `expo` y herramientas de Jest | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) y relacionados: inyección de comandos en Windows (crítica). Publicada el 29 de noviembre | Tony (#65) |
| 2026-12-29 | ws | 7.5.15 | `react-native`, `metro`, `@react-native/dev-middleware`, `react-devtools-core` | [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr): agotar memoria con respuestas pong (alta, `<=7.5.13`). Se eligió la 7.5.15 y no la 7.5.16 porque esa tenía menos de dos semanas | Tony (#65) |
| 2026-12-29 | terser | 5.51.4 | `metro-minify-terser` | [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44): el sourcemap filtra el código fuente (moderada) | Tony (#65) |
| 2026-12-29 | node-forge | 1.5.0 | `expo` → `@expo/cli` | **Excepción a la regla de dos semanas** (publicada el 27 de diciembre), aprobada por Joel: la 1.4.x tiene avisos altos hasta la 1.4.5 (firma de certificados alterable y `subjectAltName` ignorado) y la 1.5.0 es la primera sin ellos. No se usa la 1.6.0 (publicada el 29 de diciembre) | Tony (#65) |

## Backend (backend/)
| Fecha | Paquete | Versión | Para qué | Quién |
|---|---|---|---|---|
| 2026-11-20 | @nestjs/common | 12.5.0 | Decoradores, módulos y utilidades base de NestJS | Dependabot (#24) |
| 2026-11-20 | @nestjs/core | 12.5.0 | Núcleo de NestJS (inyección de dependencias y arranque) | Dependabot (#24) |
| 2026-11-22 | @nestjs/jwt | 12.0.5 | Firmar y verificar el token de acceso (JWT de 15 minutos) (B06) | Joel |
| 2026-12-06 | @nestjs/throttler | 6.8.0 | Límite global de peticiones por IP, contado en Redis con memoria de respaldo (B12) | Joel |
| 2026-11-20 | @nestjs/platform-express | 12.5.0 | Servidor HTTP de NestJS sobre Express | Dependabot (#24) |
| 2026-11-17 | @nestjs/swagger | 12.1.2 | Documentación interactiva de la API en `/docs`, solo en desarrollo (B04) | Joel |
| 2026-11-20 | @prisma/adapter-pg | 7.10.1 | Conectar Prisma 7 a PostgreSQL mediante pg; misma versión que Prisma (B05 infraestructura) | Joel |
| 2026-11-08 | @prisma/client | 7.10.1 | Cliente de Prisma para consultar PostgreSQL | Tony |
| 2026-11-22 | argon2 | 0.45.2 | Cifrar y verificar contraseñas con argon2id; trae binarios precompilados para Windows y Linux (B05) | Joel |
| 2026-12-06 | helmet | 8.3.0 | Cabeceras de seguridad HTTP (CSP, HSTS, nosniff) y ocultar X-Powered-By (B12) | Joel |
| 2026-12-08 | google-auth-library | 11.3.4 | Verificar el idToken de "Continuar con Google": firma, vencimiento, emisor y destinatario (B32). Se eligió la 11.3.4 y no la 11.4.0 porque esa tenía menos de dos semanas publicada; sin avisos de seguridad | Joel |
| 2026-12-02 | ioredis | 6.0.0 | Cliente de Redis para la caché corta de permisos del guard (B43). Se eligió la 6.0.0 y no la 6.1.x porque esas tenían menos de dos semanas publicadas | Joel |
| 2026-12-08 | nodemailer | 10.6.1 | Enviar los correos con código por SMTP (Brevo, `CORREO_TRANSPORTE=smtp`). Trae sus propios tipos. Se eligió la 10.6.1 y no la 10.6.2 a 10.6.5 porque esas tenían menos de dos semanas publicadas; sin avisos de seguridad (los de 2026 llegan hasta la 10.1.3) | Joel |
| 2026-12-12 | openai | 7.65.0 | Cliente del asistente de IA (`src/ia/proveedores.ts`): habla con Gemini por su API compatible con OpenAI, y sirve igual para Groq u OpenRouter cambiando `IA_BASE_URL`. Se eligió 7.65.0 y no 7.66–7.74 porque esas tenían menos de dos semanas | Joel |
| 2026-11-20 | pg | 8.23.1 | Controlador de PostgreSQL que usa el adaptador de Prisma (B05 infraestructura) | Joel |
| 2026-11-08 | reflect-metadata | 0.2.2 | Metadatos de decoradores; lo exige NestJS | Tony |
| 2026-11-08 | rxjs | 7.8.2 | Flujos reactivos; lo exige NestJS (interceptores y guards) | Tony |
| 2026-11-20 | zod | 4.6.7 | Validar el cuerpo de las peticiones y las variables de entorno; misma versión que el frontend (B05 infraestructura) | Joel |

Solo para desarrollo (`devDependencies`, no van al servidor en producción):
| Fecha | Paquete | Versión | Para qué | Quién |
|---|---|---|---|---|
| 2026-11-20 | @nestjs/cli | 12.0.13 | Compilar y arrancar la API (`nest build`, `nest start`) | Dependabot (#24) |
| 2026-11-08 | @nestjs/schematics | 12.0.13 | Plantillas de `nest generate` para módulos y servicios | Tony |
| 2026-11-20 | @nestjs/testing | 12.5.0 | Crear módulos de prueba en Jest | Dependabot (#24) |
| 2026-11-08 | @types/express | 5.0.6 | Tipos de Express para TypeScript | Tony |
| 2026-11-08 | @types/jest | 30.0.0 | Tipos de TypeScript para las pruebas | Tony |
| 2026-11-17 | @types/node | 26.6.6 | Tipos de Node; alineados con Node 26 del equipo (B01) | Joel |
| 2026-11-08 | @types/supertest | 7.2.1 | Tipos de Supertest | Tony |
| 2026-11-17 | dotenv | 17.4.2 | Cargar el `.env` en `prisma.config.ts`; Prisma 7 ya no lo lee solo (B01) | Joel |
| 2026-11-08 | jest | 30.5.2 | Pruebas unitarias y e2e | Tony |
| 2026-11-20 | oxlint | 1.93.0 | Revisar estilo y errores comunes del código | Dependabot (#24) |
| 2026-11-20 | oxlint-tsgolint | 7.0.2007 | Reglas de oxlint que usan los tipos (por ejemplo, promesas sin esperar) | Dependabot (#24) |
| 2026-11-20 | prettier | 3.10.1 | Formato del código | Dependabot (#24) |
| 2026-11-08 | prisma | 7.10.1 | CLI de Prisma: migraciones y generación del cliente | Tony |
| 2026-11-08 | source-map-support | 0.5.21 | Errores con la línea del código TypeScript original | Tony |
| 2026-11-08 | supertest | 7.3.2 | Peticiones HTTP en las pruebas e2e | Tony |
| 2026-11-08 | ts-jest | 29.4.15 | Correr las pruebas de Jest escritas en TypeScript | Tony |
| 2026-11-08 | ts-loader | 9.6.2 | Compilar TypeScript cuando se usa webpack en Nest | Tony |
| 2026-11-08 | ts-node | 10.9.2 | Ejecutar TypeScript sin compilar (depuración de pruebas; desde B08 también corre el seed de Prisma) | Tony |
| 2026-11-08 | tsconfig-paths | 4.2.0 | Resolver los alias de rutas de `tsconfig.json` | Tony |
| 2026-11-08 | typescript | 6.0.3 | Tipado estático | Tony |

### Versiones forzadas (`overrides` en `backend/package.json`)
Dependencias transitivas que se fijan a mano por seguridad. Cada una se quita
cuando el paquete que la trae ya use una versión corregida.

| Fecha | Paquete | Versión | Lo trae | Por qué | Quitar cuando | Quién |
|---|---|---|---|---|---|---|
| 2026-12-08 | effect | 3.22.5 | `prisma` 7.10.1 → `@prisma/config` 7.10.1 (fija `3.20.0`) | [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw): ReDoS en `Schema.TemplateLiteral` (alta, `<=3.22.0`). Issue #27. Es la última versión con más de dos semanas publicada | Salga un Prisma 7.x cuyo `@prisma/config` traiga `effect` > 3.22.0 (`npm view @prisma/config dependencies.effect`) | Joel |
| 2026-12-12 | cross-spawn | 7.1.1 | `argon2` 0.45.2 → `cross-env` 10.1.0 (producción); también `jest` → `execa` y `@prisma/dev` → `foreground-child` (desarrollo) | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) y [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f): inyección de comandos y argumentos en Windows (crítica, `7.0.0 - 7.1.0`). Publicada el 28 de noviembre: cumple los 14 días | El lock resuelva `cross-spawn` >= 7.1.1 sin el override (`npm ls cross-spawn --all` después de quitarlo) | Joel |

### Versiones forzadas (`overrides` en `frontend/package.json`)
Mismas reglas que las del backend.

| Fecha | Paquete | Versión | Lo trae | Por qué | Quitar cuando | Quién |
|---|---|---|---|---|---|---|
| 2026-12-30 | css-select | 7.0.0 (solo dentro de `react-native-svg`) | `react-native-svg` 15.16.0 (pide `^5.1.0`) | `css-select` 5 solo acepta `domutils` 3, que tiene [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w) y [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762) (alta) sin arreglo en 3.x. La 7.0.0 trae `domutils` 4.1.2 (corregida). Todo lo nuevo tiene más de 14 días. La app solo usa `Svg` y `Path` (`components/icono.tsx`): la entrada de `react-native-svg` no carga `css-select`, así que el salto mayor no cambia nada al correr. Probado en el emulador: Inicio y Más con todos los íconos | `react-native-svg` pida `css-select` >= 7 o un `domutils` corregido (`npm view react-native-svg dependencies`) | Anthony |

Quitado en B01: `@nestjs/observe` (lo agregó la plantilla de Nest, nunca se
instaló y enviaba telemetría a un servicio externo). La observabilidad se
decidirá aparte.