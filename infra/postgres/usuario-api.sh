#!/usr/bin/env bash
# Usuario de PostgreSQL con el que se conecta la API en producción (RLS,
# docs/api/rls.md). Lo corre el servicio "usuario-api" del compose de
# producción, como administrador y después de las migraciones, en cada
# despliegue: si el usuario ya existe solo se actualiza su clave, así rotarla
# es cambiar POSTGRES_API_CLAVE y volver a desplegar.
#
# Variables: PGHOST, PGUSER, PGPASSWORD, PGDATABASE (el administrador),
# API_USUARIO y API_CLAVE.
set -euo pipefail

: "${API_USUARIO:?falta API_USUARIO}"
: "${API_CLAVE:?falta API_CLAVE}"

if [ "$API_USUARIO" = "$PGUSER" ]; then
  echo "POSTGRES_API_USUARIO no puede ser el administrador: la API se saltaría RLS." >&2
  exit 1
fi
if [ "${#API_CLAVE}" -lt 24 ]; then
  echo "POSTGRES_API_CLAVE: al menos 24 caracteres (openssl rand -hex 32)." >&2
  exit 1
fi

# Los valores van como variables de psql (:'x' los escapa como texto y format
# con %I / %L como identificador y literal): nada del entorno se pega crudo en
# el SQL. ON_ERROR_STOP: cualquier error corta el despliegue.
psql -v ON_ERROR_STOP=1 -q \
  -v usuario="$API_USUARIO" \
  -v clave="$API_CLAVE" <<'SQL'
-- leggal_api lo crea la migración rls_aislamiento_empresas.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'leggal_api') THEN
    RAISE EXCEPTION 'Falta el rol leggal_api: ¿corrió el servicio migrar?';
  END IF;
END
$$;

SELECT format(
  'CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION',
  :'usuario'
) WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'usuario') \gexec

-- También en cada despliegue: si alguien le dio más permisos a mano, se le quitan.
SELECT format(
  'ALTER ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L',
  :'usuario', :'clave'
) \gexec

SELECT format('GRANT leggal_api TO %I', :'usuario') \gexec

-- Comprobación final: si algo quedó mal, el despliegue se detiene aquí.
-- Mira el usuario y todos los roles de los que es miembro (directo o
-- heredado): con SET ROLE podría pasar a cualquiera de ellos.
SELECT coalesce(bool_or(rolsuper OR rolbypassrls), false) AS peligroso
FROM pg_roles WHERE pg_has_role(:'usuario', oid, 'MEMBER') \gset
\if :peligroso
  DO $$ BEGIN RAISE EXCEPTION 'El usuario de la API (o un rol del que es miembro) es superusuario o tiene BYPASSRLS'; END $$;
\endif
SQL

echo "Usuario de la API listo: ${API_USUARIO} (miembro de leggal_api, sin BYPASSRLS)."
