-- El dispositivo deja de ser un enum cerrado (android, ios, web, desconocido)
-- y pasa a ser un objeto en jsonb que arma el backend con User-Agent y
-- Client Hints (src/comun/peticion/dispositivo.ts):
--   sesiones.dispositivo        → jsonb
--   auditoria.dispositivo       → se mueve a auditoria.detalle.dispositivo
--
-- Prisma generaba DROP COLUMN + ADD COLUMN, que borraba el dato; aquí se
-- convierte cada valor anterior al objeto nuevo. Los registros viejos solo
-- tenían X-Dispositivo, así que quedan con "fuente": "x-dispositivo" (o
-- "ninguna" si era desconocido) y sin User-Agent.

CREATE FUNCTION pg_temp.dispositivo_a_json(valor "dispositivo") RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object(
    'plataforma', CASE valor WHEN 'android' THEN 'android'
                             WHEN 'ios'     THEN 'ios'
                             ELSE 'desconocida' END,
    'cliente',    CASE valor WHEN 'android' THEN 'app'
                             WHEN 'ios'     THEN 'app'
                             WHEN 'web'     THEN 'navegador'
                             ELSE 'desconocido' END,
    'movil',      CASE WHEN valor IN ('android', 'ios') THEN to_jsonb(true)
                       ELSE 'null'::jsonb END,
    'navegador',  NULL,
    'fuente',     CASE WHEN valor IN ('android', 'ios') THEN 'x-dispositivo'
                       ELSE 'ninguna' END,
    'userAgent',  NULL
  )
$$;

-- sesiones: se cambia el tipo en el lugar, convirtiendo cada fila.
ALTER TABLE "sesiones" ALTER COLUMN "dispositivo" DROP DEFAULT;
ALTER TABLE "sesiones"
  ALTER COLUMN "dispositivo" TYPE JSONB
  USING pg_temp.dispositivo_a_json("dispositivo");

-- auditoria: el dispositivo pasa dentro de detalle (que ya era jsonb). Es la
-- única vez que se actualiza la bitácora: todavía no tiene el bloqueo de
-- UPDATE (llega con B36).
UPDATE "auditoria"
SET "detalle" = COALESCE("detalle", '{}'::jsonb)
             || jsonb_build_object('dispositivo', pg_temp.dispositivo_a_json("dispositivo"));
ALTER TABLE "auditoria" DROP COLUMN "dispositivo";

-- La función usa el enum: se quita antes que él.
DROP FUNCTION pg_temp.dispositivo_a_json("dispositivo");
DROP TYPE "dispositivo";
