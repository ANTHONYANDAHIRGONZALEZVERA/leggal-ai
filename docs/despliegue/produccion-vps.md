# Despliegue en producción (VPS)

Cubre B15 (imagen y compose), B16 (preparar el VPS), B17 (primer despliegue),
B23 (respaldos), B25 (monitor externo) y B50 (desplegar una versión nueva).

| Archivo | Qué es |
|---|---|
| [`backend/Dockerfile`](../../backend/Dockerfile) | Imagen de la API en varias etapas: `migraciones` (con la CLI de Prisma) y `produccion` (solo `dist/` y dependencias de producción, usuario `node`) |
| [`docker-compose.prod.yml`](../../docker-compose.prod.yml) | PostgreSQL, Redis, migraciones, usuario de la API, API y Caddy |
| [`infra/caddy/Caddyfile`](../../infra/caddy/Caddyfile) | HTTPS automático (Let's Encrypt) y proxy hacia la API |
| [`infra/postgres/usuario-api.sh`](../../infra/postgres/usuario-api.sh) | Crea o actualiza el usuario restringido de la API |
| [`infra/scripts/respaldo-bd.sh`](../../infra/scripts/respaldo-bd.sh) | Respaldo diario cifrado hacia Cloudflare R2 |
| [`.env.prod.example`](../../.env.prod.example) | Todas las variables, con valores de ejemplo |

## Arquitectura

```
Internet ──443/80──► caddy ──red "web"──► api:3000 ──red "interna"──► db:5432
                                             │                       redis:6379
                                             └──► Brevo (SMTP), Expo (salida)
```

- **Solo Caddy publica puertos** (80, 443 y 443/udp para HTTP/3). La base y
  Redis no tienen puertos en el VPS y están en una red `internal`, sin salida
  a internet.
- **Arranque en orden**, con `depends_on`:
  1. `db` y `redis` sanos;
  2. `migrar` ejecuta `prisma migrate deploy` y termina;
  3. `usuario-api` crea o actualiza el usuario de la API;
  4. `api` arranca y queda sana con `/health/live`;
  5. arranca `caddy`.

  Si un paso falla, los siguientes no arrancan.
- **La API corre en modo endurecido:**
  - sistema de archivos de solo lectura, salvo el volumen de fotos y `/tmp`;
  - sin capacidades de Linux, con `no-new-privileges` y como usuario `node`.

### Dos usuarios de PostgreSQL (RLS)

| Usuario | Variable | Puede | Lo usan |
|---|---|---|---|
| Administrador | `POSTGRES_ADMIN_USUARIO` | Todo (superusuario del contenedor, dueño de las tablas) | `migrar`, `usuario-api` y los respaldos |
| API | `POSTGRES_API_USUARIO` | Iniciar sesión y pasar a `leggal_api`. No es superusuario, no tiene BYPASSRLS y no es dueño de nada | Solo la API |

La API nunca recibe la clave del administrador. Al conectarse pasa al rol
`leggal_api` (`-c role=leggal_api`), así que todas sus consultas quedan
sujetas a RLS. Además, como su usuario de login tampoco es superusuario, un
`RESET ROLE` no le sirve para saltarse las políticas. Detalle en
[docs/api/rls.md](../api/rls.md).

`usuario-api.sh` corre en **cada** despliegue: crea el usuario si no existe,
le pone la clave de `.env.prod` (así se rota) y le **quita** cualquier
permiso extra que alguien le haya dado a mano. Si al final el usuario quedó
como superusuario o con BYPASSRLS, o es miembro de un rol que lo sea
(podría pasar a él con `SET ROLE`), el despliegue se detiene.

## B16: preparar el VPS (una sola vez)

Referencia: Ubuntu 24.04 LTS, 2 vCPU, 4 GB de RAM y 40 GB de disco.

1. **Usuario de despliegue**, sin contraseña y con llave SSH:
   ```bash
   adduser --disabled-password --gecos "" despliegue
   mkdir -p /home/despliegue/.ssh
   cp ~/.ssh/authorized_keys /home/despliegue/.ssh/
   chown -R despliegue:despliegue /home/despliegue/.ssh
   ```
   No va en el grupo `sudo`. Sí va en el grupo `docker` (paso 4), que
   equivale a root en ese servidor: esa llave se cuida igual que la de root.
2. **SSH solo con llave.** En `/etc/ssh/sshd_config`: `PasswordAuthentication no`
   y `PermitRootLogin prohibit-password`. Después, `systemctl reload ssh`.
3. **Firewall:**
   ```bash
   ufw default deny incoming && ufw default allow outgoing
   ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
   ufw enable
   ```
   Docker publica sus puertos por fuera de ufw. Por eso en el compose **solo
   Caddy** tiene `ports:`. Nunca se publica la base ni Redis.
4. **Docker** desde el repositorio oficial
   ([docs.docker.com/engine/install/ubuntu](https://docs.docker.com/engine/install/ubuntu/)),
   con el plugin `docker compose`. Después, `usermod -aG docker despliegue`.
5. **Actualizaciones de seguridad automáticas:** `apt install unattended-upgrades`.
6. **DNS:** un registro A (y AAAA si hay IPv6) de `DOMINIO_API` hacia la IP
   del VPS. Tiene que resolver **antes** del primer arranque, porque si no
   Caddy no obtiene el certificado.

## B17: primer despliegue

Como el usuario `despliegue`:

```bash
sudo mkdir -p /srv/leggal-ai && sudo chown despliegue: /srv/leggal-ai   # (como root)
git clone https://github.com/ANTHONYANDAHIRGONZALEZVERA/leggal-ai.git /srv/leggal-ai
cd /srv/leggal-ai
cp .env.prod.example .env.prod && chmod 600 .env.prod
# Llenar .env.prod. Cada clave con: openssl rand -hex 32
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

Comprobar:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod ps   # migrar y usuario-api: Exited (0)
docker compose -f docker-compose.prod.yml --env-file .env.prod logs migrar usuario-api
curl -fsS https://$DOMINIO_API/health/ready                         # 200, base y Redis "ok"
```

Antes de poner la URL en la app:

- `SMTP_USUARIO` y `SMTP_CLAVE` son los de Brevo (SMTP & API → SMTP) y el
  remitente de `CORREO_REMITENTE` está verificado en Brevo, idealmente con un
  dominio propio autenticado (SPF y DKIM, B20).
- `CORS_ORIGENES` solo lleva orígenes `https://`. Vacío si solo se usa la app
  nativa.
- La API no arranca si en producción falta algo obligatorio: lo valida
  `src/config/entorno.ts`.

**No hace falta correr el seed:** crear una empresa ya asegura el catálogo
de módulos y los roles base.

## B50: desplegar una versión nueva

```bash
cd /srv/leggal-ai
git fetch && git checkout <commit o etiqueta>     # lo que ya está en main
VERSION_IMAGEN=$(git rev-parse --short HEAD) \
  docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
curl -fsS https://$DOMINIO_API/health/ready
```

- El compose reconstruye las imágenes, corre las migraciones pendientes,
  vuelve a pasar por `usuario-api` y recién entonces reemplaza la API.
  Compose solo recrea lo que cambió. La imagen de `migrar` lleva el código,
  así que una versión nueva siempre vuelve a pasar por las migraciones. Un
  `up -d` sin cambios no toca nada.
- Para forzar el ciclo completo (por ejemplo, después de cambiar
  `POSTGRES_API_CLAVE`): `up -d --force-recreate migrar usuario-api api`.
- **Antes de una migración que cambie datos**, conviene correr un respaldo a
  mano (`infra/scripts/respaldo-bd.sh`).
- Las migraciones solo van hacia adelante. Volver a la imagen anterior **no**
  deshace una migración aplicada: para eso se restaura el respaldo.
- La API se reemplaza en el momento (unos segundos sin servicio). Desplegar
  sin cortes necesitaría dos réplicas detrás de Caddy; queda para cuando haya
  usuarios reales.

## B23: respaldos diarios

`infra/scripts/respaldo-bd.sh` hace lo siguiente:

1. `pg_dump` en formato custom, como administrador. Con el usuario de la API,
   RLS escondería filas.
2. Comprueba el volcado con `pg_restore --list`.
3. Empaqueta las fotos de perfil en un `tar.gz`.
4. Cifra los dos archivos con AES-256 (`openssl enc -pbkdf2`, clave
   `RESPALDO_CLAVE`). Sin cifrar no queda nada en disco.
5. Sube todo a `r2:$R2_BUCKET/postgres/<fecha>/`, con rclone 1.76.0 en un
   contenedor.
6. Borra los respaldos locales de más de `RESPALDO_DIAS_LOCALES` días.
7. Avisa a `RESPALDO_AVISO_URL` si salió bien, o a `…/fail` si no.

**Configuración en Cloudflare (una vez):**

- Bucket privado `leggal-respaldos`.
- Token de API de R2 con permiso **Object Read & Write solo sobre ese
  bucket**.
- Regla de ciclo de vida que borre los objetos de `postgres/` a los **30
  días**.

**Cron en el VPS** (`crontab -e` como `despliegue`):

```cron
15 3 * * * /srv/leggal-ai/infra/scripts/respaldo-bd.sh >> /home/despliegue/respaldo.log 2>&1
```

**`RESPALDO_CLAVE` también se guarda fuera del VPS**, en el gestor de claves
de los dos. Si se pierde el VPS y con él la clave, los respaldos de R2 no
sirven.

### Restaurar un respaldo

Hay que ensayarlo al menos una vez antes de tener datos reales, en una base
nueva y no sobre la de producción:

```bash
# Que los archivos bajados de R2 estén completos
sha256sum -c SHA256SUMS
# Descifrar (con la RESPALDO_CLAVE de ese momento)
export RESPALDO_CLAVE='…'
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:RESPALDO_CLAVE \
  -in leggal.dump.enc -out leggal.dump

# Restaurar en la base (con la API detenida)
docker compose -f docker-compose.prod.yml --env-file .env.prod stop api
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T db \
  pg_restore -U "$POSTGRES_ADMIN_USUARIO" -d "$POSTGRES_BD" --clean --if-exists < leggal.dump
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d   # pasa por usuario-api

# Fotos
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:RESPALDO_CLAVE \
  -in archivos.tar.gz.enc -out archivos.tar.gz
docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm --no-deps \
  --entrypoint tar -v "$PWD:/r:ro" api -C /app -xzf /r/archivos.tar.gz
```

El volcado incluye el rol `leggal_api` en los GRANT y las políticas de RLS.
El usuario de la API lo recrea `usuario-api` al volver a levantar.

## B25: monitor externo

Uptime Robot (plan gratuito) o similar:

| Monitor | Tipo | Cada | Aviso |
|---|---|---|---|
| `https://$DOMINIO_API/health/ready` | HTTP(s), espera 200 | 5 minutos | Correo a los dos |
| Respaldo diario (`RESPALDO_AVISO_URL`) | Heartbeat (healthchecks.io) | 1 día, 1 hora de gracia | Correo a los dos |

- `/health/ready` responde 503 si la base o Redis fallan.
- `/health/live` no se monitorea desde afuera: es para el healthcheck de
  Docker, que reinicia la API si se cuelga.

## Probar el compose en una PC

Con Docker Desktop y otro `.env` fuera del repositorio:

```bash
# DOMINIO_API=localhost (Caddy usa su propia autoridad local), PUERTO_HTTP=18080,
# PUERTO_HTTPS=18443, SMTP_USUARIO y SMTP_CLAVE
# con cualquier valor (los correos fallan, pero la API arranca).
export COMPOSE_PROJECT_NAME=leggal-prueba
docker compose -f docker-compose.prod.yml --env-file ../env.prueba up -d --build
curl -k https://localhost:18443/health/ready
RESPALDO_SIN_SUBIR=1 ENV_PROD=../env.prueba RESPALDO_CARPETA=../respaldos-prueba infra/scripts/respaldo-bd.sh
docker compose -f docker-compose.prod.yml --env-file ../env.prueba down -v
```

- `COMPOSE_PROJECT_NAME` separa los contenedores y volúmenes de los de
  desarrollo, y el script de respaldo lo respeta.
- En Git Bash (Windows): `ENV_PROD` y `RESPALDO_CARPETA` van con rutas
  `C:/...` (`cygpath -m`), porque el script desactiva la conversión de
  rutas. Además, sin `flock` el script avisa y sigue sin candado.
Lo que se comprobó así está en
[docs/pruebas/backend/despliegue.md](../pruebas/backend/despliegue.md).

## Pendiente

- Despliegue automático desde GitHub Actions al fusionar en `main`: necesita
  la llave SSH en GitHub Secrets y solo para workflows de `main` (plan, sección
  de seguridad del repositorio).
- R2 para las fotos (`ALMACENAMIENTO_TRANSPORTE`), en lugar del volumen local.
- Contratar el VPS y el dominio (B10).
