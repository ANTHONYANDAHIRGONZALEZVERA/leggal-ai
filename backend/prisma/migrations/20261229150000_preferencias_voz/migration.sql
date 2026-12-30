-- Voz del asistente (POST /ia/tts, docs/api/ia.md "Voz").

-- Nueva operación para consumos_ia. PostgreSQL permite ADD VALUE dentro de
-- la transacción de la migración mientras no se use el valor en ella.
ALTER TYPE "operacion_ia" ADD VALUE 'sintetizar_voz';

-- Preferencias de la persona. Null = la voz y la velocidad por defecto.
-- La lista de voces se valida en la API (src/ia/voz.ts): puede crecer sin
-- migrar. La velocidad se acota también aquí.
ALTER TABLE "perfiles"
  ADD COLUMN "voz_asistente" VARCHAR(40),
  ADD COLUMN "velocidad_voz" DOUBLE PRECISION,
  ADD CONSTRAINT "perfiles_velocidad_voz_rango"
    CHECK ("velocidad_voz" IS NULL OR ("velocidad_voz" >= 0.5 AND "velocidad_voz" <= 2));
