#!/usr/bin/env bash
# Respaldo diario (B23): PostgreSQL y fotos de perfil, cifrados, hacia
# Cloudflare R2. Lo corre cron en el VPS, como el usuario de despliegue:
#
#   15 3 * * * /srv/leggal-ai/infra/scripts/respaldo-bd.sh >> /var/log/leggal/respaldo.log 2>&1
#
# Pasos: pg_dump (formato custom) → comprobar que se puede restaurar →
# fotos en tar.gz → cifrar con AES-256 (openssl, clave RESPALDO_CLAVE) →
# subir a R2 con rclone (en contenedor) → borrar los locales viejos → avisar
# al monitor. Restaurar: docs/despliegue/produccion-vps.md#restaurar-un-respaldo
#
# Variables (de .env.prod; ver .env.prod.example): POSTGRES_ADMIN_USUARIO,
# POSTGRES_BD, RESPALDO_CLAVE, R2_CUENTA_ID, R2_ACCESS_KEY_ID,
# R2_SECRET_ACCESS_KEY, R2_BUCKET y, opcionales, RESPALDO_DIAS_LOCALES (7)
# y RESPALDO_AVISO_URL (healthchecks.io o similar).
#
# RESPALDO_SIN_SUBIR=1 hace todo menos subir (para probarlo en una PC).
set -Eeuo pipefail
umask 077
# Solo cuenta en Git Bash (Windows): que no convierta /app en C:/Program Files/Git/app
# al pasarlo a docker. En Linux no hace nada.
export MSYS_NO_PATHCONV=1

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_PROD="${ENV_PROD:-$RAIZ/.env.prod}"
CARPETA="${RESPALDO_CARPETA:-$RAIZ/respaldos}"
IMAGEN_RCLONE="rclone/rclone:1.76.0"

# Lee una variable de .env.prod sin ejecutarlo (source fallaría con valores
# como "Leggal AI <no-responder@...>" y ejecutaría lo que haya adentro).
leer() {
  local valor
  valor="$(grep -E "^$1=" "$ENV_PROD" | tail -n 1 | cut -d= -f2- || true)"
  valor="${valor%\"}"; valor="${valor#\"}"
  printf '%s' "$valor"
}

[ -f "$ENV_PROD" ] || { echo "No existe $ENV_PROD" >&2; exit 1; }
ADMIN="$(leer POSTGRES_ADMIN_USUARIO)"
BD="$(leer POSTGRES_BD)"
export RESPALDO_CLAVE="$(leer RESPALDO_CLAVE)"
DIAS="$(leer RESPALDO_DIAS_LOCALES)"; DIAS="${DIAS:-7}"
AVISO="$(leer RESPALDO_AVISO_URL)"

avisar() { # $1: "" si salió bien, "/fail" si no
  [ -n "$AVISO" ] && curl -fsS -m 10 --retry 3 "${AVISO}$1" > /dev/null || true
}
DESTINO=""
# Si algo falla, no quedan a medias ni copias sin cifrar en el disco.
trap 'echo "$(date -u +%FT%TZ) ERROR en la línea $LINENO" >&2; [ -n "$DESTINO" ] && rm -rf "$DESTINO"; avisar /fail' ERR

[ -n "$ADMIN" ] && [ -n "$BD" ] || { echo "Faltan POSTGRES_ADMIN_USUARIO o POSTGRES_BD" >&2; exit 1; }
if [ "${#RESPALDO_CLAVE}" -lt 32 ]; then
  echo "RESPALDO_CLAVE: al menos 32 caracteres. Guárdala también FUERA del VPS: sin ella no se restaura." >&2
  exit 1
fi

# Un respaldo a la vez (si uno se cuelga, el de mañana no se le encima).
mkdir -p "$CARPETA"
if command -v flock > /dev/null; then
  exec 9> "$CARPETA/.lock"
  flock -n 9 || { echo "Ya hay un respaldo corriendo" >&2; exit 1; }
else
  # Ubuntu lo trae (util-linux); Git Bash en Windows no (solo para probar).
  echo "Aviso: sin flock, no se evita que dos respaldos corran a la vez" >&2
fi

compose() { docker compose -f "$RAIZ/docker-compose.prod.yml" --env-file "$ENV_PROD" "$@"; }

FECHA="$(date -u +%Y%m%dT%H%M%SZ)"
DESTINO="$CARPETA/$FECHA"
mkdir -p "$DESTINO"
echo "$(date -u +%FT%TZ) Respaldo $FECHA"

# 1. Base completa, como administrador (pg_dump tiene que ver todas las filas:
#    con el usuario de la API, RLS las escondería).
compose exec -T db pg_dump -U "$ADMIN" -d "$BD" --format=custom --compress=9 \
  > "$DESTINO/leggal.dump"

# 2. Que el archivo sirva: pg_restore lo lee entero sin restaurar nada.
compose exec -T db pg_restore --list < "$DESTINO/leggal.dump" > /dev/null
echo "  base: $(du -h "$DESTINO/leggal.dump" | cut -f1), verificada"

# 3. Fotos de perfil (volumen de la API).
compose exec -T api tar -C /app -czf - uploads > "$DESTINO/archivos.tar.gz"
echo "  fotos: $(du -h "$DESTINO/archivos.tar.gz" | cut -f1)"

# 4. Cifrar. Hay datos personales y hashes de contraseñas: en R2 solo entra
#    cifrado. Las copias sin cifrar no quedan en el disco.
for archivo in leggal.dump archivos.tar.gz; do
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
    -pass env:RESPALDO_CLAVE \
    -in "$DESTINO/$archivo" -out "$DESTINO/$archivo.enc"
  rm -f "$DESTINO/$archivo"
done
(cd "$DESTINO" && sha256sum ./*.enc > SHA256SUMS)

# 5. Subir a R2. rclone en contenedor (versión fija): nada que instalar en el
#    VPS. La retención en R2 la pone una regla de ciclo de vida del bucket.
if [ "${RESPALDO_SIN_SUBIR:-0}" != "1" ]; then
  docker run --rm \
    -v "$DESTINO:/datos:ro" \
    -e RCLONE_CONFIG_R2_TYPE=s3 \
    -e RCLONE_CONFIG_R2_PROVIDER=Cloudflare \
    -e RCLONE_CONFIG_R2_ACCESS_KEY_ID="$(leer R2_ACCESS_KEY_ID)" \
    -e RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$(leer R2_SECRET_ACCESS_KEY)" \
    -e RCLONE_CONFIG_R2_ENDPOINT="https://$(leer R2_CUENTA_ID).r2.cloudflarestorage.com" \
    -e RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true \
    "$IMAGEN_RCLONE" copy /datos "r2:$(leer R2_BUCKET)/postgres/$FECHA" --checksum
  echo "  subido a R2: postgres/$FECHA"
else
  echo "  RESPALDO_SIN_SUBIR=1: no se sube"
fi

# 6. Limpieza local: los últimos días quedan en el VPS para restaurar rápido.
find "$CARPETA" -mindepth 1 -maxdepth 1 -type d -mtime +"$DIAS" -exec rm -rf {} +

avisar ""
echo "$(date -u +%FT%TZ) Listo"
