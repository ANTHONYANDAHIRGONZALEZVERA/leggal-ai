# Entorno de desarrollo

> Regla: si instalas una herramienta, plugin o dependencia, actualiza este archivo
> y docs/procesos/dependencias.md en el mismo PR.

## Herramientas del equipo (Windows)
| Herramienta | Versión | Para qué |
|---|---|---|
| Windows | 10.0.26300.9711 | Sistema operativo |
| Node.js | 26.13.0 (LTS) | NestJS y Expo |
| npm | 11.20.0 | Paquetes (no actualizar a la 12 sin acordarlo) |
| Git | 2.56.0.windows.4 | Control de versiones |
| WSL | 3.0.3.0 (kernel 6.18.54.1-1) | Requisito de Docker en Windows |
| Docker Desktop | 4.98.0 (Docker 29.9.2) | PostgreSQL y Redis locales |
| Claude Code | 2.1.319 | Desarrollo con IA en la terminal |
| EAS CLI | 27.5.0 | Compilar y subir la app a Google Play |
| VS Code | 1.145.2 (x64) | Editor |
| Expo Go (teléfono) | (versión de la tienda) | Ver la app en el teléfono mientras se desarrolla |
| scrcpy | 3.3.4 (win64) | Ver y controlar el celular Android en la PC por USB (trae adb) |
| GitHub CLI | 2.104.0 | Abrir y revisar PRs desde la terminal (`winget install --id GitHub.cli -e`, luego `gh auth login`) |
| Python | 3.15.2 | security-guidance (día 1) y Graphify (día 10) |

## Ver el celular en la PC (scrcpy)
Sirve para revisar la app de Expo Go en una ventana de la PC, sacar capturas y
dejar que Claude Code las tome con adb para comprobar cambios en Android.

1. Descargar `scrcpy-win64-v3.3.4.zip` desde https://github.com/Genymobile/scrcpy/releases
   y descomprimirlo (por ejemplo en Descargas). No necesita instalación.
2. En el celular: Ajustes → Acerca del teléfono → tocar 7 veces "Número de
   compilación" para activar las Opciones de desarrollador. Después, en
   Opciones de desarrollador, activar **Depuración USB**.
3. Conectar el celular por USB y aceptar el aviso "¿Permitir depuración USB?".
4. Abrir `scrcpy.exe` (doble clic). La pantalla del celular aparece en la PC.
5. Con `npx expo start` corriendo, abrir la app en Expo Go como siempre.

Captura desde Git Bash, dentro de la carpeta de scrcpy:
`./adb.exe exec-out screencap -p > captura.png`

## Emulador Android (medir la fluidez sin celular)
Opcional. Sirve para que Claude Code vea la app y mida los cuadros por segundo
con las herramientas de Android, en un Android limitado como un celular barato.
Todo queda en la carpeta del usuario; no cambia el PATH.

| Herramienta | Versión | Dónde |
|---|---|---|
| Java (Temurin JDK) | 21.0.13.1+2 | `%LOCALAPPDATA%\Programs\jdk-21…` (lo pide el kit de Android) |
| Android command-line tools | 17093898 | `%LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest` |
| Android Emulator | 37.3.10 | `%LOCALAPPDATA%\Android\Sdk\emulator` |
| Android platform-tools (adb) | 37.0.3 | `%LOCALAPPDATA%\Android\Sdk\platform-tools` |
| Imagen de Android 14 | system-images;android-34;default;x86_64 (4.0.0) | `%LOCALAPPDATA%\Android\Sdk\system-images` |

Requisito de Windows (una vez, como administrador, y reiniciar):
`Enable-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform -All`

## Extensiones de VS Code recomendadas
ESLint, Prettier, Prisma, Docker y Expo Tools.

## Plugins de Claude Code
| Plugin | Cómo instalarlo | Para qué |
|---|---|---|
| expo@anthropic-plugin-directory | `claude plugin install expo@anthropic-plugin-directory` | Skills oficiales de Expo y EAS |
| security-guidance@anthropic-plugin-directory (2.0.17) | `claude plugin install security-guidance@anthropic-plugin-directory` | Avisa si Claude escribe código con patrones peligrosos y revisa cada cambio con IA. Requiere Python 3.8+ en el PATH. Las reglas del proyecto están en `.claude/claude-security-guidance.md` |

Notas de security-guidance:
- Cada revisión consume uso de la cuenta de Claude (por defecto usa el modelo más
  reciente de Opus). Si gasta demasiado, definir la variable
  `SECURITY_REVIEW_MODEL=claude-sonnet-5-5`.
- Reglas personales que no se suben: `.claude/claude-security-guidance.local.md`.
- Su registro está en `~/.claude/security/log.txt`.
- Si Claude y la persona no coinciden en un aviso, decide la persona.

## Cuentas necesarias (una por persona, nunca se suben al repositorio)
- GitHub, con acceso al repositorio.
- Expo (expo.dev), para EAS.
- Claude, para iniciar sesión en Claude Code.
- Google Play Console (pendiente de decidir si es personal o de organización).
- Google AI Studio (aistudio.google.com), para la clave del asistente de IA
  (`IA_API_KEY`, docs/api/ia.md). Cada persona usa la suya en su `.env`; la
  de producción va solo en el `.env` del VPS. Sin clave, la API usa un
  proveedor simulado.

## Google Cloud: "Continuar con Google" (B32, F27–F29)
- Credencial **web** (OAuth): su ID va en `GOOGLE_CLIENT_ID` del backend y en
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` del frontend. Es el destinatario del
  idToken; no es secreto.
- Credencial **Android** del mismo proyecto, con el paquete de la app y una
  huella SHA-1 por cada firma: la build de desarrollo (`eas credentials` o
  `keytool` sobre el debug.keystore), la clave de subida y la "App signing key
  certificate" de Google Play. Si falta la de la build que corre, Google
  responde DEVELOPER_ERROR y la app muestra "Google rechazó la configuración".
- iOS todavía no: hace falta una credencial iOS y agregar el plugin de
  `@react-native-google-signin/google-signin` en `app.json` con su `iosUrlScheme`.
- La librería es nativa: Google funciona en la build de desarrollo
  (`npx expo run:android` o EAS con `expo-dev-client`), no en Expo Go ni en la
  web. Con `expo-dev-client` instalado, `npm start` abre la build de
  desarrollo; para seguir usando Expo Go: `npm run start:go`.

## Problemas conocidos en Windows
- Si npm da "ejecución de scripts deshabilitada" en PowerShell:
  `Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser`
- Si WSL da `REGDB_E_CLASSNOTREG`, activar las funciones con dism
  (Microsoft-Windows-Subsystem-Linux y VirtualMachinePlatform) y reiniciar.
- Si `claude plugin install expo@claude-plugins-official` dice "not found":
  en nuestra versión el catálogo se llama `anthropic-plugin-directory`.
  Usar `claude plugin install expo@anthropic-plugin-directory`.
- Si npm avisa de "install-scripts not yet covered by allowScripts" y el programa
  no arranca, instalar con `--allow-scripts=<nombre-del-paquete>`.
- Cada persona usa su propia cuenta de Expo y su propia sesión de Claude Code;
  nunca se suben al repositorio.
- Si Prisma da `P1010: User was denied access` aunque Docker esté `healthy`,
  probablemente hay un PostgreSQL instalado en Windows (servicio
  `postgresql-x64-17`) ocupando el puerto 5432. Se comprueba en PowerShell con
  `Get-NetTCPConnection -LocalPort 5432 -State Listen`. Solución: en el `.env`
  poner `POSTGRES_PUERTO=5433`, cambiar el puerto de `DATABASE_URL` a 5433 y
  correr `docker compose up -d` otra vez.

## Servicios en Docker
| Servicio | Imagen y versión | Puerto |
|---|---|---|
| PostgreSQL + pgvector | pgvector/pgvector:0.8.7-pg16-bookworm | 5432 (configurable con `POSTGRES_PUERTO`) |
| Redis | redis:7.4.12-bookworm | 6379 |

Los dos tienen healthcheck (`pg_isready` y `redis-cli ping`). Con
`docker compose ps` se ve si están `healthy` antes de migrar o arrancar la API.

### Imágenes de producción (B15, `docker-compose.prod.yml`)
Además de las dos de arriba (las mismas versiones):

| Imagen y versión | Para qué |
|---|---|
| node:26.13.0-bookworm-slim | Base de `backend/Dockerfile` (compilar y correr la API) |
| caddy:2.11.9-alpine | Proxy con HTTPS automático delante de la API |
| rclone/rclone:1.76.0 | Subir los respaldos a Cloudflare R2 (`infra/scripts/respaldo-bd.sh`) |

Guía: [docs/despliegue/produccion-vps.md](../despliegue/produccion-vps.md).

Desde B43 la API usa Redis (`REDIS_URL` en `.env`) para la caché corta de
permisos. Es opcional: sin él la API funciona igual, consultando la base. Las
pruebas e2e sí lo necesitan.

## Cómo dejarlo andando (compañero nuevo)
1. Instalar las herramientas de la tabla con esas versiones.
2. `git clone` del repositorio.
3. Instalar el plugin de Claude Code (ver sección Plugins).
4. `eas login` con tu propia cuenta de Expo y comprobar con `eas whoami`.
5. Instalar Expo Go en el teléfono.
6. En backend/ y frontend/: `npm ci`.
7. Copiar `.env.example` a `.env` y completar los valores. En `frontend/` es
   opcional y se llama `.env.local`: sin él la app usa la API simulada
   (cuentas de prueba, contraseña `Leggal2026!`: `demo@leggal.ai` entra a
   Inicio y `nuevo@leggal.ai` siempre entra al onboarding). En desarrollo, el
   Login muestra dos botones para entrar con ellas sin escribir.
8. En backend/: `docker compose up -d` y esperar a que `docker compose ps`
   muestre los dos servicios como `healthy`.
9. En backend/: `npx prisma migrate dev` (aplica las migraciones), luego
   `npx prisma generate`, `npm run db:seed` (módulos y roles base; se puede
   repetir sin problema) y `npm run start:dev`.
   Prisma necesita el `.env` del paso 7: sin `DATABASE_URL` falla con
   `Cannot resolve environment variable: DATABASE_URL`.