# Pruebas: despliegue en producción (B15–B17, B23, B25, B50)

> Qué se prueba: [`docs/despliegue/produccion-vps.md`](../../despliegue/produccion-vps.md).
> Cómo correr las pruebas: [`docs/pruebas/backend.md`](../backend.md).

Fecha: 2026-12-12 · Rama: `feat/B15-B17-infraestructura-produccion` · Responsable: Joel

## Resumen

| Tipo | Qué | Resultado |
|---|---|---|
| Unitarias | `src/config/entorno.spec.ts`: variable vacía = no definida | ✅ 1 caso nuevo (30 suites, 378 casos) |
| Compose de producción completo en Docker Desktop | Imagen, arranque en orden, HTTPS, RLS con el usuario restringido, respaldo y restauración | ✅ a mano, abajo |
| `infra/postgres/usuario-api.sh` contra la base de desarrollo | Crear, repetir, corregir permisos de más y rechazar al administrador | ✅ a mano |

El compose se probó con `COMPOSE_PROJECT_NAME=leggal-prueba`,
`DOMINIO_API=localhost` (autoridad local de Caddy), los puertos 18080 y 18443
y un `.env` fuera del repositorio con claves de `openssl rand -hex 32`. Al
terminar se borró todo con `down -v`.

## Imagen (`backend/Dockerfile`)

| Caso | Resultado |
|---|---|
| `docker build --target produccion` | ✅ 193 MB. Solo `dist/`, `node_modules` de producción y `package.json`. Corre como `node` |
| Etapa `migraciones` | ✅ `prisma migrate deploy` aplicó las 7 migraciones en una base vacía |
| Healthcheck de la imagen (`/health/live` con `fetch`) | ✅ `healthy` a los segundos de arrancar |
| `argon2` (binario nativo) en `bookworm-slim` | ✅ Registro y login funcionan |

## Arranque y orden

| Caso | Resultado |
|---|---|
| `db` y `redis` sanos → `migrar` → `usuario-api` → `api` sana → `caddy` | ✅ `migrar` y `usuario-api` terminan con `Exited (0)` |
| Si la API no arranca, Caddy no arranca | ✅ Visto con el error de abajo: `caddy` quedó en `Created` |
| `up -d` de nuevo sin cambios | ✅ No toca nada; "No pending migrations to apply"; `/health/ready` en 200 |

**Error encontrado y corregido:** Docker Compose pasa `EXPO_ACCESS_TOKEN=""`
cuando la variable está vacía, y la validación del entorno rechazaba el texto
vacío de una variable opcional. Ahora `validarEntorno` trata una variable
vacía como no definida. Las obligatorias siguen fallando; lo cubre la
unitaria nueva.

## HTTPS y cabeceras (Caddy)

| Caso | Resultado |
|---|---|
| `GET https://localhost:18443/health/ready` | ✅ 200, `baseDatos` y `redis` en `ok` |
| `http://` | ✅ `308` hacia `https://` |
| Cabeceras | ✅ CSP `default-src 'none'`, HSTS y `Alt-Svc` (HTTP/3). Sin `Server` ni `X-Powered-By` |
| IP en la bitácora | ✅ La del cliente (`172.24.0.1`), no la de Caddy (`172.24.0.3`): `X-Forwarded-For` con `PROXIES_DE_CONFIANZA=1` |
| Puertos publicados | ✅ Solo Caddy. La base y Redis no tienen puertos en el host |

## Flujo real a través de Caddy (con RLS y el usuario restringido)

| Paso | Resultado |
|---|---|
| `POST /auth/register` | ✅ 201. El correo no sale (clave de Resend falsa) y la API lo registra como error sin romper el registro |
| `POST /auth/login` | ✅ 200 |
| `POST /tenants` (cruce `crear_empresa` de RLS) | ✅ 201 |
| `GET /members` con el token de la empresa | ✅ La persona como Administradora |
| `GET /auth/me` | ✅ |
| `POST /users/me/avatar` con la API de solo lectura | ✅ 200: escribe en el volumen de fotos |

## Usuarios de PostgreSQL

| Caso | Resultado |
|---|---|
| Roles | ✅ `leggal_admin` superusuario; `leggal_app` y `leggal_api` sin superusuario ni BYPASSRLS |
| `leggal_app` sin contexto | ✅ `current_user = leggal_app`, 0 filas en `membresias` |
| `leggal_app` intenta `SET ROLE leggal_admin` | ✅ `permission denied` |
| `usuario-api.sh` dos veces seguidas | ✅ Idempotente |
| Alguien le da `SUPERUSER` a mano y se vuelve a desplegar | ✅ El script se lo quita (`rolsuper = f`) |
| Alguien hace `GRANT leggal_admin TO leggal_app` (directo o a través de otro rol) y se vuelve a desplegar | ✅ El script se detiene: `leggal_app` podría pasar al superusuario con `SET ROLE` |
| `POSTGRES_API_USUARIO` igual al administrador | ✅ Se niega (código 1) y la API no arranca |

## Respaldo y restauración (B23)

| Caso | Resultado |
|---|---|
| `respaldo-bd.sh` con `RESPALDO_SIN_SUBIR=1` | ✅ Volcado verificado con `pg_restore --list` y fotos; los dos cifrados (`.enc`) con `SHA256SUMS` |
| Falla a mitad (base inexistente) | ✅ Se borra la carpeta: **no quedan copias sin cifrar** en el disco |
| `sha256sum -c` | ✅ OK |
| Descifrar con la clave correcta / equivocada | ✅ / `bad decrypt` |
| Restaurar en una base nueva | ✅ Mismos conteos (usuarios, membresías, roles, eventos); RLS forzado en las 5 tablas y las 11 políticas |
| Fotos | ✅ El `tar.gz` trae `uploads/avatares/<usuario>/<archivo>` |

La subida a R2 no se probó: se prueba en el VPS con el bucket y el token
reales (B23), y de paso el aviso a `RESPALDO_AVISO_URL`.

## Pendiente en el VPS

- B16: firewall, SSH y Docker en el servidor real.
- B17: certificado real de Let's Encrypt con el dominio.
- B23: subida a R2 y regla de 30 días.
- B25: monitores en Uptime Robot y healthchecks.io.
- B50: primer despliegue de una versión nueva con migraciones.
