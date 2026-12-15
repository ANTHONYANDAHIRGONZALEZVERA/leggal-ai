-- B36: seguridad a nivel de fila (Row-Level Security) en las cinco tablas con
-- tenant_id. Aunque una consulta de la API olvide filtrar por empresa,
-- PostgreSQL solo devuelve (y solo deja escribir) las filas de la empresa del
-- contexto. Arquitectura completa en docs/api/rls.md.
--
-- Cómo llega el contexto: la API ejecuta cada consulta dentro de una
-- transacción que antes hace set_config(..., true) (local a la transacción)
-- con estos valores. Sin contexto, las funciones devuelven NULL y ninguna
-- política deja pasar nada.
--   app.tenant_id       → la empresa activa (tid del JWT).
--   app.usuario_id      → la persona (sub del JWT): "Mis empresas".
--   app.hash_invitacion → el hash del código que se está canjeando.

-- 1) Rol de la API. Los superusuarios y los dueños de las tablas se saltan
--    RLS, así que la API trabaja con un rol aparte, sin BYPASSRLS. No puede
--    iniciar sesión: la conexión entra con su usuario y pasa a este rol
--    (opción "role" al conectar, ver src/prisma/prisma.service.ts). El rol
--    es de todo el servidor, por eso se crea solo si no existe (la base
--    sombra de prisma migrate dev comparte servidor).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'leggal_api') THEN
    CREATE ROLE leggal_api NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Quien corre las migraciones (y la API en desarrollo) tiene que poder
-- cambiar a este rol. En producción la API usa otro usuario, miembro de
-- leggal_api (docs/api/rls.md).
GRANT leggal_api TO CURRENT_USER;

-- 2) Permisos: datos sí, estructura no (no puede crear ni borrar tablas, ni
--    tocar el historial de migraciones).
GRANT USAGE ON SCHEMA public TO leggal_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO leggal_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO leggal_api;
-- Condicional: en la base sombra de prisma migrate dev la tabla no existe.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE "_prisma_migrations" FROM leggal_api;
  END IF;
END
$$;
-- Las tablas de migraciones futuras reciben los mismos permisos.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO leggal_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO leggal_api;
-- La bitácora (B46) solo se agrega: ni la API puede cambiar ni borrar eventos.
REVOKE UPDATE, DELETE ON TABLE "auditoria" FROM leggal_api;

-- 3) Lectura del contexto. '' (sin valor) cuenta como NULL; con NULL ninguna
--    comparación da verdadero, así que sin contexto no se ve nada.
CREATE FUNCTION app_tenant_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE FUNCTION app_usuario_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.usuario_id', true), '')::uuid $$;

CREATE FUNCTION app_hash_invitacion() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.hash_invitacion', true), '') $$;

-- 4) Políticas. Cada tabla tiene la de su empresa (leer y escribir solo con
--    tenant_id = empresa del contexto) y, aparte, solo las excepciones de
--    lectura que piden los flujos anteriores a elegir empresa. Las
--    políticas de una misma operación se suman (OR).

-- roles: los de la empresa; además, para "Mis empresas" y "Mis solicitudes",
-- los roles de las membresías propias, y para la vista previa de un código,
-- el rol que ese código asigna.
CREATE POLICY roles_empresa ON "roles"
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

CREATE POLICY roles_de_mis_membresias ON "roles" FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM "membresias" m
    WHERE m."tenant_id" = "roles"."tenant_id"
      AND m."rol_id" = "roles"."id"
      AND m."usuario_id" = app_usuario_id()
  ));

CREATE POLICY roles_del_codigo ON "roles" FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM "invitaciones" i
    WHERE i."tenant_id" = "roles"."tenant_id"
      AND i."rol_id" = "roles"."id"
      AND i."hash_codigo" = app_hash_invitacion()
  ));

-- rol_permisos: solo la empresa. Los permisos de otra empresa nunca hacen
-- falta fuera de ella.
CREATE POLICY rol_permisos_empresa ON "rol_permisos"
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

-- membresias: las de la empresa; además la persona **lee** las suyas en
-- todas sus empresas (excepción membresias(usuario_id) de CLAUDE.md). Para
-- escribir, siempre la empresa.
CREATE POLICY membresias_empresa ON "membresias"
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

CREATE POLICY membresias_propias ON "membresias" FOR SELECT
  USING ("usuario_id" = app_usuario_id());

-- invitaciones: las de la empresa; además **leer** la del código que se
-- canjea (excepción invitaciones(hash_codigo) de CLAUDE.md). Sin el código
-- exacto no se ve ninguna.
CREATE POLICY invitaciones_empresa ON "invitaciones"
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

CREATE POLICY invitaciones_por_codigo ON "invitaciones" FOR SELECT
  USING ("hash_codigo" = app_hash_invitacion());

-- auditoria: la empresa lee la suya; la persona lee sus eventos sin empresa
-- (el límite de intentos con códigos los cuenta). Agregar: en la empresa
-- del contexto o sin empresa (registro, login, foto). Sin UPDATE ni DELETE.
CREATE POLICY auditoria_empresa ON "auditoria" FOR SELECT
  USING ("tenant_id" = app_tenant_id());

CREATE POLICY auditoria_propia_sin_empresa ON "auditoria" FOR SELECT
  USING ("tenant_id" IS NULL AND "actor_id" = app_usuario_id());

CREATE POLICY auditoria_agregar ON "auditoria" FOR INSERT
  WITH CHECK ("tenant_id" IS NULL OR "tenant_id" = app_tenant_id());

-- 5) Activar. FORCE para que tampoco se salte el dueño de las tablas si
--    algún día no es superusuario (los superusuarios siempre se la saltan:
--    por eso el rol de arriba).
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;
ALTER TABLE "rol_permisos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rol_permisos" FORCE ROW LEVEL SECURITY;
ALTER TABLE "membresias" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "membresias" FORCE ROW LEVEL SECURITY;
ALTER TABLE "invitaciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitaciones" FORCE ROW LEVEL SECURITY;
ALTER TABLE "auditoria" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auditoria" FORCE ROW LEVEL SECURITY;
